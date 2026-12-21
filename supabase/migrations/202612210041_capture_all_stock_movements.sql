-- Capture all product quantity changes, including POS, purchases, returns and exchanges.
alter table public.stock_movements
  drop constraint if exists stock_movements_movement_type_check;
alter table public.stock_movements
  add constraint stock_movements_movement_type_check
  check (movement_type in ('addition','adjustment','system'));

create or replace function public.capture_product_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_key uuid;
begin
  if current_setting('al_syed.skip_stock_movement', true) = 'true' then
    return new;
  end if;
  if old.quantity is not distinct from new.quantity then
    return new;
  end if;

  v_key := gen_random_uuid();
  insert into public.stock_movements(
    business_id,branch_id,product_id,product_name,product_code,movement_type,
    previous_quantity,quantity_change,new_quantity,reason,idempotency_key,created_by
  ) values (
    new.business_id,new.branch_id,new.id,new.name,coalesce(new.code,new.barcode,new.sku),
    'system',old.quantity,new.quantity-old.quantity,new.quantity,
    'Stock changed by an authorized business transaction',v_key,
    coalesce(auth.uid(),'00000000-0000-0000-0000-000000000000'::uuid)
  );
  return new;
end;
$function$;

drop trigger if exists products_capture_stock_movement on public.products;
create trigger products_capture_stock_movement
after update of quantity on public.products
for each row
when (old.quantity is distinct from new.quantity)
execute function public.capture_product_stock_movement();

-- Manual stock RPC writes its own richer movement row; suppress the generic trigger for that update.
create or replace function public.adjust_inventory_stock(
  target_business_id uuid,
  target_branch_id uuid,
  target_product_id uuid,
  target_expected_quantity numeric,
  target_new_quantity numeric,
  target_reason text,
  target_movement_type text,
  target_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_product public.products%rowtype;
  v_existing public.stock_movements%rowtype;
  v_previous numeric(14,3);
  v_change numeric(14,3);
  v_reason text := btrim(coalesce(target_reason, ''));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if target_business_id is null or target_branch_id is null or target_product_id is null or target_idempotency_key is null then
    raise exception 'Required inventory adjustment details are missing';
  end if;
  if target_expected_quantity is null or target_expected_quantity < 0 or target_new_quantity is null or target_new_quantity < 0 then
    raise exception 'Stock quantities must be zero or greater';
  end if;
  if target_movement_type not in ('addition','adjustment') then raise exception 'Unsupported stock movement type'; end if;
  if v_reason = '' or length(v_reason)>500 then raise exception 'A valid stock adjustment reason is required'; end if;
  if not public.has_branch_access(target_business_id,target_branch_id,'edit') then
    raise exception 'You do not have permission to adjust stock in this branch';
  end if;

  select * into v_existing from public.stock_movements
  where business_id=target_business_id and idempotency_key=target_idempotency_key;
  if found then
    if v_existing.branch_id<>target_branch_id
       or v_existing.product_id is distinct from target_product_id
       or v_existing.previous_quantity<>target_expected_quantity
       or v_existing.new_quantity<>target_new_quantity
       or v_existing.reason<>v_reason
       or v_existing.movement_type<>target_movement_type then
      raise exception 'Idempotency key was already used for a different stock adjustment';
    end if;
    return jsonb_build_object('success',true,'replayed',true,'movement_id',v_existing.id,
      'product_id',v_existing.product_id,'previous_quantity',v_existing.previous_quantity,
      'quantity_change',v_existing.quantity_change,'new_quantity',v_existing.new_quantity);
  end if;

  select * into v_product from public.products
  where id=target_product_id and business_id=target_business_id and branch_id=target_branch_id and is_active=true
  for update;
  if not found then raise exception 'Active product was not found in the selected branch'; end if;

  v_previous:=v_product.quantity;
  if v_previous<>target_expected_quantity then
    raise exception 'Stock changed since this screen was loaded. Refresh inventory and retry.';
  end if;
  v_change:=target_new_quantity-v_previous;
  if v_change=0 then raise exception 'New quantity is the same as current stock'; end if;
  if target_movement_type='addition' and v_change<=0 then raise exception 'Stock addition must increase quantity'; end if;

  perform set_config('al_syed.skip_stock_movement','true',true);
  update public.products set quantity=target_new_quantity,updated_at=now()
  where id=target_product_id and business_id=target_business_id and branch_id=target_branch_id;

  insert into public.stock_movements(
    business_id,branch_id,product_id,product_name,product_code,movement_type,
    previous_quantity,quantity_change,new_quantity,reason,idempotency_key,created_by
  ) values (
    target_business_id,target_branch_id,v_product.id,v_product.name,v_product.code,
    target_movement_type,v_previous,v_change,target_new_quantity,v_reason,target_idempotency_key,auth.uid()
  ) returning * into v_existing;

  return jsonb_build_object('success',true,'replayed',false,'movement_id',v_existing.id,
    'product_id',v_existing.product_id,'previous_quantity',v_existing.previous_quantity,
    'quantity_change',v_existing.quantity_change,'new_quantity',v_existing.new_quantity);
end;
$function$;

revoke all on function public.adjust_inventory_stock(uuid,uuid,uuid,numeric,numeric,text,text,uuid) from public,anon;
grant execute on function public.adjust_inventory_stock(uuid,uuid,uuid,numeric,numeric,text,text,uuid) to authenticated;
