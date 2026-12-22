-- Inventory module/action authorization for trusted write RPCs.
-- A nested module object is authoritative; legacy flags are fallback only if absent.
create or replace function public.has_branch_module_access(p_business_id uuid,p_branch_id uuid,p_module text,p_action text,p_legacy_action text default null)
returns boolean language sql stable security definer set search_path=''
as $$
 select public.is_business_admin(p_business_id) or exists(
  select 1 from public.branch_memberships bm
  where bm.business_id=p_business_id and bm.branch_id=p_branch_id
   and bm.user_id=auth.uid() and bm.is_active=true
   and case when jsonb_typeof(bm.permissions->p_module)='object'
    then coalesce(bm.permissions #>> array[p_module,p_action],'false')='true'
    else coalesce(bm.permissions->>coalesce(p_legacy_action,p_action),'false')='true' end
 );
$$;
revoke all on function public.has_branch_module_access(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.has_branch_module_access(uuid,uuid,text,text,text) to authenticated;

-- Rebuild product save RPC with module-specific create/edit authorization.
create or replace function public.save_inventory_product(
 p_business_id uuid,p_branch_id uuid,p_product_id uuid,p_name text,p_code text,
 p_barcode text,p_sku text,p_category_id uuid,p_purchase_price numeric,
 p_sale_price numeric,p_minimum_stock integer,p_opening_quantity numeric default 0
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_product public.products%rowtype; v_name text:=btrim(coalesce(p_name,'')); v_code text:=btrim(coalesce(p_code,''));
 v_barcode text:=nullif(btrim(coalesce(p_barcode,'')),''); v_sku text:=nullif(btrim(coalesce(p_sku,'')),'');
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_business_id is null or p_branch_id is null or p_product_id is null then raise exception 'Business, branch and product are required'; end if;
 if v_name='' or v_code='' then raise exception 'Product name and item code are required'; end if;
 if length(v_name)>200 or length(v_code)>100 or length(coalesce(v_barcode,''))>100 or length(coalesce(v_sku,''))>100 then raise exception 'Product name, code, barcode or SKU is too long'; end if;
 if p_purchase_price is null or p_sale_price is null or p_purchase_price<0 or p_sale_price<0 then raise exception 'Product prices must be zero or greater'; end if;
 if p_minimum_stock is null or p_minimum_stock<0 or p_opening_quantity is null or p_opening_quantity<0 then raise exception 'Stock quantities must be zero or greater'; end if;
 if p_category_id is not null and not exists(select 1 from public.product_categories c where c.id=p_category_id and c.business_id=p_business_id) then raise exception 'Selected category does not belong to this business'; end if;
 select * into v_product from public.products where id=p_product_id and business_id=p_business_id and branch_id=p_branch_id for update;
 if found then
  if not public.has_branch_module_access(p_business_id,p_branch_id,'inventory','edit','edit') then raise exception 'Inventory edit permission required'; end if;
  update public.products set name=v_name,code=v_code,barcode=v_barcode,sku=v_sku,category_id=p_category_id,purchase_price=p_purchase_price,sale_price=p_sale_price,minimum_stock=p_minimum_stock,updated_at=now()
   where id=p_product_id and business_id=p_business_id and branch_id=p_branch_id returning * into v_product;
  return jsonb_build_object('success',true,'replayed',false,'product',to_jsonb(v_product));
 end if;
 if not public.has_branch_module_access(p_business_id,p_branch_id,'inventory','create','create') then raise exception 'Inventory create permission required'; end if;
 insert into public.products(id,business_id,branch_id,category_id,name,code,barcode,sku,purchase_price,sale_price,quantity,minimum_stock,is_active,created_at,updated_at)
 values(p_product_id,p_business_id,p_branch_id,p_category_id,v_name,v_code,v_barcode,v_sku,p_purchase_price,p_sale_price,p_opening_quantity,p_minimum_stock,true,now(),now()) returning * into v_product;
 if p_opening_quantity>0 then
  insert into public.stock_movements(business_id,branch_id,product_id,product_name,product_code,movement_type,previous_quantity,quantity_change,new_quantity,reason,idempotency_key,created_by)
  values(p_business_id,p_branch_id,p_product_id,v_name,coalesce(v_code,v_barcode,v_sku),'addition',0,p_opening_quantity,p_opening_quantity,'Opening stock at product creation',gen_random_uuid(),auth.uid());
 end if;
 return jsonb_build_object('success',true,'replayed',false,'product',to_jsonb(v_product));
exception when unique_violation then raise exception 'Item code, barcode or SKU already exists in this business';
end; $$;

create or replace function public.archive_inventory_product(p_business_id uuid,p_branch_id uuid,p_product_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_product public.products%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not public.has_branch_module_access(p_business_id,p_branch_id,'inventory','delete','delete') then raise exception 'Inventory delete permission required'; end if;
 update public.products set is_active=false,updated_at=now() where id=p_product_id and business_id=p_business_id and branch_id=p_branch_id returning * into v_product;
 if not found then raise exception 'Product not found in selected branch'; end if;
 return jsonb_build_object('success',true,'product_id',v_product.id);
end; $$;

create or replace function public.adjust_inventory_stock(
 target_business_id uuid,target_branch_id uuid,target_product_id uuid,target_expected_quantity numeric,
 target_new_quantity numeric,target_reason text,target_movement_type text,target_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_product public.products%rowtype; v_existing public.stock_movements%rowtype;
 v_previous numeric(14,3); v_change numeric(14,3); v_reason text:=btrim(coalesce(target_reason,''));
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if target_business_id is null or target_branch_id is null or target_product_id is null or target_idempotency_key is null then raise exception 'Required inventory adjustment details are missing'; end if;
 if target_expected_quantity is null or target_expected_quantity<0 or target_new_quantity is null or target_new_quantity<0 then raise exception 'Stock quantities must be zero or greater'; end if;
 if target_movement_type not in ('addition','adjustment') then raise exception 'Unsupported stock movement type'; end if;
 if v_reason='' or length(v_reason)>500 then raise exception 'A valid stock adjustment reason is required'; end if;
 if not public.has_branch_module_access(target_business_id,target_branch_id,'inventory','adjust_stock','edit') then raise exception 'Inventory stock adjustment permission required'; end if;
 select * into v_existing from public.stock_movements where business_id=target_business_id and idempotency_key=target_idempotency_key;
 if found then
  if v_existing.branch_id<>target_branch_id or v_existing.product_id is distinct from target_product_id or v_existing.previous_quantity<>target_expected_quantity or v_existing.new_quantity<>target_new_quantity or v_existing.reason<>v_reason or v_existing.movement_type<>target_movement_type then raise exception 'Idempotency key was already used for a different stock adjustment'; end if;
  return jsonb_build_object('success',true,'replayed',true,'movement_id',v_existing.id,'product_id',v_existing.product_id,'previous_quantity',v_existing.previous_quantity,'quantity_change',v_existing.quantity_change,'new_quantity',v_existing.new_quantity);
 end if;
 select * into v_product from public.products where id=target_product_id and business_id=target_business_id and branch_id=target_branch_id and is_active=true for update;
 if not found then raise exception 'Active product was not found in the selected branch'; end if;
 v_previous:=v_product.quantity;
 if v_previous<>target_expected_quantity then raise exception 'Stock changed since this screen was loaded. Refresh inventory and retry.'; end if;
 v_change:=target_new_quantity-v_previous;
 if v_change=0 then raise exception 'New quantity is the same as current stock'; end if;
 if target_movement_type='addition' and v_change<=0 then raise exception 'Stock addition must increase quantity'; end if;
 -- Use the private transaction marker; client-settable custom GUCs cannot suppress stock auditing.
 insert into private.stock_movement_suppressions(transaction_id,product_id)
 values (pg_catalog.txid_current(),target_product_id);
 update public.products set quantity=target_new_quantity,updated_at=now() where id=target_product_id and business_id=target_business_id and branch_id=target_branch_id;
 insert into public.stock_movements(business_id,branch_id,product_id,product_name,product_code,movement_type,previous_quantity,quantity_change,new_quantity,reason,idempotency_key,created_by)
 values(target_business_id,target_branch_id,v_product.id,v_product.name,v_product.code,target_movement_type,v_previous,v_change,target_new_quantity,v_reason,target_idempotency_key,auth.uid()) returning * into v_existing;
 return jsonb_build_object('success',true,'replayed',false,'movement_id',v_existing.id,'product_id',v_existing.product_id,'previous_quantity',v_existing.previous_quantity,'quantity_change',v_existing.quantity_change,'new_quantity',v_existing.new_quantity);
end; $$;

revoke all on function public.save_inventory_product(uuid,uuid,uuid,text,text,text,text,uuid,numeric,numeric,integer,numeric) from public,anon;
grant execute on function public.save_inventory_product(uuid,uuid,uuid,text,text,text,text,uuid,numeric,numeric,integer,numeric) to authenticated;
revoke all on function public.archive_inventory_product(uuid,uuid,uuid) from public,anon;
grant execute on function public.archive_inventory_product(uuid,uuid,uuid) to authenticated;
revoke all on function public.adjust_inventory_stock(uuid,uuid,uuid,numeric,numeric,text,text,uuid) from public,anon;
grant execute on function public.adjust_inventory_stock(uuid,uuid,uuid,numeric,numeric,text,text,uuid) to authenticated;


-- Extend the trusted staff provisioning RPC to persist validated nested inventory grants.
create or replace function public.assign_branch_staff_membership(
 p_business_id uuid,p_branch_id uuid,p_user_id uuid,p_role text,p_permissions jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required for staff membership provisioning'; end if;
 if p_business_id is null or p_branch_id is null or p_user_id is null then raise exception 'Business, branch and user are required'; end if;
 if p_role not in ('admin','manager','staff') then raise exception 'Invalid branch role'; end if;
 if coalesce(jsonb_typeof(p_permissions),'')<>'object' then raise exception 'Permissions must be a JSON object'; end if;
 if exists(select 1 from jsonb_each(p_permissions) e where e.key not in ('view','create','edit','delete','inventory')) then
   raise exception 'Invalid permission document';
 end if;
 if exists(select 1 from jsonb_each(p_permissions) e where e.key in ('view','create','edit','delete') and jsonb_typeof(e.value)<>'boolean') then
   raise exception 'Legacy permissions must be booleans';
 end if;
 if jsonb_typeof(p_permissions->'inventory') is not null and jsonb_typeof(p_permissions->'inventory')<>'object' then raise exception 'Inventory permissions must be an object'; end if;
 if exists(select 1 from jsonb_each(coalesce(p_permissions->'inventory','{}'::jsonb)) e where e.key not in ('view','create','edit','delete','adjust_stock') or jsonb_typeof(e.value)<>'boolean') then raise exception 'Invalid inventory permission'; end if;
 if not exists(select 1 from public.branches b where b.id=p_branch_id and b.business_id=p_business_id and b.is_active=true) then raise exception 'Active branch not found in this business'; end if;
 insert into public.business_members(business_id,user_id,role) values(p_business_id,p_user_id,'staff')
 on conflict(business_id,user_id) do update set role='staff' where public.business_members.role='staff' returning id into v_membership_id;
 if v_membership_id is null then raise exception 'This user already has an administrator membership; staff provisioning was refused'; end if;
 v_permissions:=jsonb_build_object(
  'view',coalesce((p_permissions->>'view')::boolean,false),
  'create',coalesce((p_permissions->>'create')::boolean,false),
  'edit',coalesce((p_permissions->>'edit')::boolean,false),
  'delete',coalesce((p_permissions->>'delete')::boolean,false)
 );
 if jsonb_typeof(p_permissions->'inventory')='object' then
  v_inventory:=jsonb_build_object(
   'view',coalesce((p_permissions#>>'{inventory,view}')::boolean,false),
   'create',coalesce((p_permissions#>>'{inventory,create}')::boolean,false),
   'edit',coalesce((p_permissions#>>'{inventory,edit}')::boolean,false),
   'delete',coalesce((p_permissions#>>'{inventory,delete}')::boolean,false),
   'adjust_stock',coalesce((p_permissions#>>'{inventory,adjust_stock}')::boolean,false)
  );
  v_permissions:=v_permissions||jsonb_build_object('inventory',v_inventory);
 end if;
 insert into public.branch_memberships(business_id,branch_id,user_id,role,permissions,is_active,updated_at)
 values(p_business_id,p_branch_id,p_user_id,p_role,v_permissions,true,now())
 on conflict(branch_id,user_id) do update set business_id=excluded.business_id,role=excluded.role,permissions=excluded.permissions,is_active=true,updated_at=now();
 return jsonb_build_object('success',true,'business_id',p_business_id,'branch_id',p_branch_id,'user_id',p_user_id,'business_role','staff','branch_role',p_role,'permissions',v_permissions);
end; $$;
revoke all on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) to service_role;

-- Product SELECT must use the same nested inventory.view grant as the UI.
-- Replace the legacy restrictive policy (rather than adding a second AND gate),
-- while preserving branch membership and business-admin checks in the helper.
drop policy if exists "Branch members can view products" on public.products;
create policy "Branch members can view products"
 on public.products as restrictive for select
 using (public.has_branch_module_access(business_id,branch_id,'inventory','view','view'));
