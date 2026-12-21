-- Inventory branch isolation and secure product metadata operations.
drop policy if exists "products_member_select" on public.products;
drop policy if exists "products_member_insert" on public.products;
drop policy if exists "products_member_update" on public.products;

create or replace function public.save_inventory_product(
  p_business_id uuid,
  p_branch_id uuid,
  p_product_id uuid,
  p_name text,
  p_code text,
  p_barcode text,
  p_sku text,
  p_category_id uuid,
  p_purchase_price numeric,
  p_sale_price numeric,
  p_minimum_stock integer,
  p_opening_quantity numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_product public.products%rowtype;
  v_name text := btrim(coalesce(p_name,''));
  v_code text := btrim(coalesce(p_code,''));
  v_barcode text := nullif(btrim(coalesce(p_barcode,'')),'');
  v_sku text := nullif(btrim(coalesce(p_sku,'')),'');
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_branch_id is null or p_product_id is null then
    raise exception 'Business, branch and product are required';
  end if;
  if v_name = '' or v_code = '' then raise exception 'Product name and item code are required'; end if;
  if length(v_name)>200 or length(v_code)>100 or length(coalesce(v_barcode,''))>100 or length(coalesce(v_sku,''))>100 then
    raise exception 'Product name, code, barcode or SKU is too long';
  end if;
  if p_purchase_price is null or p_sale_price is null or p_purchase_price<0 or p_sale_price<0 then
    raise exception 'Product prices must be zero or greater';
  end if;
  if p_minimum_stock is null or p_minimum_stock<0 then raise exception 'Minimum stock must be zero or greater'; end if;
  if p_opening_quantity is null or p_opening_quantity<0 then raise exception 'Opening stock must be zero or greater'; end if;
  if p_category_id is not null and not exists (
    select 1 from public.product_categories c where c.id=p_category_id and c.business_id=p_business_id
  ) then raise exception 'Selected category does not belong to this business'; end if;

  select * into v_product from public.products
  where id=p_product_id and business_id=p_business_id and branch_id=p_branch_id
  for update;

  if found then
    if not public.has_branch_access(p_business_id,p_branch_id,'edit') then
      raise exception 'You do not have permission to edit products in this branch';
    end if;
    update public.products set
      name=v_name, code=v_code, barcode=v_barcode, sku=v_sku,
      category_id=p_category_id, purchase_price=p_purchase_price,
      sale_price=p_sale_price, minimum_stock=p_minimum_stock, updated_at=now()
    where id=p_product_id and business_id=p_business_id and branch_id=p_branch_id
    returning * into v_product;
    return jsonb_build_object('success',true,'replayed',false,'product',to_jsonb(v_product));
  end if;

  if not public.has_branch_access(p_business_id,p_branch_id,'create') then
    raise exception 'You do not have permission to add products in this branch';
  end if;

  insert into public.products(
    id,business_id,branch_id,category_id,name,code,barcode,sku,
    purchase_price,sale_price,quantity,minimum_stock,is_active,created_at,updated_at
  ) values (
    p_product_id,p_business_id,p_branch_id,p_category_id,v_name,v_code,v_barcode,v_sku,
    p_purchase_price,p_sale_price,p_opening_quantity,p_minimum_stock,true,now(),now()
  ) returning * into v_product;

  if p_opening_quantity>0 then
    insert into public.stock_movements(
      business_id,branch_id,product_id,product_name,product_code,movement_type,
      previous_quantity,quantity_change,new_quantity,reason,idempotency_key,created_by
    ) values (
      p_business_id,p_branch_id,p_product_id,v_name,coalesce(v_code,v_barcode,v_sku),
      'addition',0,p_opening_quantity,p_opening_quantity,'Opening stock at product creation',
      gen_random_uuid(),auth.uid()
    );
  end if;

  return jsonb_build_object('success',true,'replayed',false,'product',to_jsonb(v_product));
exception
  when unique_violation then
    raise exception 'Item code, barcode or SKU already exists in this business';
end;
$function$;

create or replace function public.archive_inventory_product(
  p_business_id uuid,
  p_branch_id uuid,
  p_product_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_product public.products%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not public.has_branch_access(p_business_id,p_branch_id,'delete') then
    raise exception 'You do not have permission to archive products in this branch';
  end if;
  update public.products set is_active=false,updated_at=now()
  where id=p_product_id and business_id=p_business_id and branch_id=p_branch_id
  returning * into v_product;
  if not found then raise exception 'Product not found in selected branch'; end if;
  return jsonb_build_object('success',true,'product_id',v_product.id);
end;
$function$;

revoke all on function public.save_inventory_product(uuid,uuid,uuid,text,text,text,text,uuid,numeric,numeric,integer,numeric) from public,anon;
grant execute on function public.save_inventory_product(uuid,uuid,uuid,text,text,text,text,uuid,numeric,numeric,integer,numeric) to authenticated;
revoke all on function public.archive_inventory_product(uuid,uuid,uuid) from public,anon;
grant execute on function public.archive_inventory_product(uuid,uuid,uuid) to authenticated;
