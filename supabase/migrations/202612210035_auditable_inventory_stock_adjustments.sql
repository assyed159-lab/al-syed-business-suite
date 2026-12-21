-- Al Syed Business Suite: auditable, idempotent manual inventory adjustments.
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  branch_id uuid not null,
  product_id uuid,
  product_name text not null,
  product_code text,
  movement_type text not null check (movement_type in ('addition','adjustment')),
  previous_quantity numeric(14,3) not null check (previous_quantity >= 0),
  quantity_change numeric(14,3) not null,
  new_quantity numeric(14,3) not null check (new_quantity >= 0),
  reason text not null check (length(btrim(reason)) > 0),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid(),
  constraint stock_movements_business_idempotency_unique unique (business_id, idempotency_key),
  constraint stock_movements_quantity_math check (new_quantity = previous_quantity + quantity_change)
);

create index if not exists stock_movements_branch_created_idx
  on public.stock_movements (business_id, branch_id, created_at desc);
create index if not exists stock_movements_product_created_idx
  on public.stock_movements (business_id, product_id, created_at desc);

alter table public.stock_movements enable row level security;

drop policy if exists stock_movements_branch_select on public.stock_movements;
create policy stock_movements_branch_select
  on public.stock_movements
  for select to authenticated
  using (public.has_branch_access(business_id, branch_id, 'view'));

revoke all on public.stock_movements from anon, authenticated;
grant select on public.stock_movements to authenticated;

create or replace function public.adjust_inventory_stock(
  target_business_id uuid,
  target_branch_id uuid,
  target_product_id uuid,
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
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if target_business_id is null or target_branch_id is null
     or target_product_id is null or target_idempotency_key is null then
    raise exception 'Required inventory adjustment details are missing';
  end if;
  if target_new_quantity is null or target_new_quantity < 0 then
    raise exception 'New stock quantity must be zero or greater';
  end if;
  if target_movement_type not in ('addition','adjustment') then
    raise exception 'Unsupported stock movement type';
  end if;
  if v_reason = '' then
    raise exception 'Stock adjustment reason is required';
  end if;
  if length(v_reason) > 500 then
    raise exception 'Stock adjustment reason is too long';
  end if;
  if not public.has_branch_access(target_business_id, target_branch_id, 'edit') then
    raise exception 'You do not have permission to adjust stock in this branch';
  end if;

  select * into v_existing
  from public.stock_movements
  where business_id = target_business_id
    and idempotency_key = target_idempotency_key;

  if found then
    if v_existing.branch_id <> target_branch_id
       or v_existing.product_id is distinct from target_product_id
       or v_existing.new_quantity <> target_new_quantity
       or v_existing.reason <> v_reason
       or v_existing.movement_type <> target_movement_type then
      raise exception 'Idempotency key was already used for a different stock adjustment';
    end if;
    return jsonb_build_object('success', true, 'replayed', true, 'movement_id', v_existing.id,
      'product_id', v_existing.product_id, 'previous_quantity', v_existing.previous_quantity,
      'quantity_change', v_existing.quantity_change, 'new_quantity', v_existing.new_quantity);
  end if;

  select * into v_product
  from public.products
  where id = target_product_id
    and business_id = target_business_id
    and branch_id = target_branch_id
    and is_active = true
  for update;

  if not found then
    raise exception 'Active product was not found in the selected branch';
  end if;

  v_previous := v_product.quantity;
  v_change := target_new_quantity - v_previous;

  if v_change = 0 then
    raise exception 'New quantity is the same as current stock';
  end if;
  if target_movement_type = 'addition' and v_change <= 0 then
    raise exception 'Stock addition must increase quantity';
  end if;

  update public.products
  set quantity = target_new_quantity,
      updated_at = now()
  where id = target_product_id
    and business_id = target_business_id
    and branch_id = target_branch_id;

  insert into public.stock_movements (
    business_id, branch_id, product_id, product_name, product_code,
    movement_type, previous_quantity, quantity_change, new_quantity,
    reason, idempotency_key, created_by
  ) values (
    target_business_id, target_branch_id, v_product.id, v_product.name, v_product.code,
    target_movement_type, v_previous, v_change, target_new_quantity,
    v_reason, target_idempotency_key, auth.uid()
  )
  returning * into v_existing;

  return jsonb_build_object('success', true, 'replayed', false, 'movement_id', v_existing.id,
    'product_id', v_existing.product_id, 'previous_quantity', v_existing.previous_quantity,
    'quantity_change', v_existing.quantity_change, 'new_quantity', v_existing.new_quantity);
end;
$function$;

revoke all on function public.adjust_inventory_stock(uuid,uuid,uuid,numeric,text,text,uuid) from public, anon;
grant execute on function public.adjust_inventory_stock(uuid,uuid,uuid,numeric,text,text,uuid) to authenticated;
