-- Inventory permission and stock-audit integration tests.
insert into public.businesses(id) values ('10000000-0000-4000-8000-000000000001');
insert into public.business_admins(business_id,user_id)
 values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
insert into public.branches(id,business_id,name,is_active) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Main',true);
insert into public.products(id,business_id,branch_id,name,code,quantity)
 values ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Test Product','INV-001',10);
insert into public.business_members(business_id,user_id,role)
 values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','staff');
insert into public.branch_memberships(business_id,branch_id,user_id,role,permissions)
 values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','staff',
 '{"view":true,"edit":true,"inventory":{"view":true,"create":false,"edit":false,"delete":false,"adjust_stock":true}}');

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
select set_config('request.jwt.claim.role','authenticated',false);

do $test$
declare v_result jsonb; v_before integer; v_after integer; v_qty numeric;
begin
 if not public.has_branch_module_access('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','inventory','create','create') then
  raise exception 'Business admin should retain inventory access';
 end if;
 if has_function_privilege('anon','public.adjust_inventory_stock(uuid,uuid,uuid,numeric,numeric,text,text,uuid)','EXECUTE') then
  raise exception 'Anonymous role can execute stock adjustment RPC';
 end if;
 if not has_function_privilege('authenticated','public.adjust_inventory_stock(uuid,uuid,uuid,numeric,numeric,text,text,uuid)','EXECUTE') then
  raise exception 'Authenticated role cannot execute stock adjustment RPC';
 end if;
 perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
 if not public.has_branch_module_access('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','inventory','view','view') then
  raise exception 'Nested inventory.view grant was not honored';
 end if;
 if public.has_branch_module_access('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','inventory','edit','edit') then
  raise exception 'Nested inventory.edit=false must override legacy edit=true';
 end if;
 perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
 select count(*) into v_before from public.stock_movements;
 v_result:=public.adjust_inventory_stock(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',10,12,'Integration adjustment','addition',
  '50000000-0000-4000-8000-000000000020');
 if v_result->>'success'<>'true' or v_result->>'replayed'<>'false' then raise exception 'Stock adjustment failed: %',v_result; end if;
 select count(*) into v_after from public.stock_movements;
 if v_after<>v_before+1 then raise exception 'Expected exactly one detailed stock movement, got %',v_after-v_before; end if;
 v_result:=public.adjust_inventory_stock(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',10,12,'Integration adjustment','addition',
  '50000000-0000-4000-8000-000000000020');
 if v_result->>'replayed'<>'true' then raise exception 'Idempotent adjustment replay failed'; end if;
 select count(*) into v_before from public.stock_movements;
 if v_before<>v_after then raise exception 'Idempotent replay duplicated stock movement'; end if;
 select quantity into v_qty from public.products where id='30000000-0000-4000-8000-000000000001';
 if v_qty<>12 then raise exception 'Unexpected final stock quantity %',v_qty; end if;
 update public.branch_memberships
 set permissions=jsonb_set(permissions,'{inventory,adjust_stock}','false'::jsonb)
 where user_id='40000000-0000-4000-8000-000000000002'
   and branch_id='20000000-0000-4000-8000-000000000001';
 perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
 begin
  perform public.adjust_inventory_stock(
   '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
   '30000000-0000-4000-8000-000000000001',12,13,'Denied adjustment','addition',
   '50000000-0000-4000-8000-000000000021');
  raise exception 'Unexpected stock adjustment without inventory.adjust_stock';
 exception when others then
  if sqlerrm='Unexpected stock adjustment without inventory.edit' then raise; end if;
  if position('Inventory stock adjustment permission required' in sqlerrm)=0 then raise; end if;
 end;
end;
$test$;

-- Browser-settable custom GUCs must never suppress stock audit rows.
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
do $audit$
declare v_before integer; v_after integer;
begin
 select count(*) into v_before from public.stock_movements;
 perform set_config('al_syed.skip_stock_movement','true',true);
 update public.products set quantity=quantity+1 where id='30000000-0000-4000-8000-000000000001';
 select count(*) into v_after from public.stock_movements;
 if v_after<>v_before+1 then raise exception 'Client-settable GUC bypassed stock audit'; end if;
end;
$audit$;

select 'inventory permission PostgreSQL integration checks passed' as result;

-- Exercise product SELECT RLS as the authenticated role, not the table owner.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $rls$
declare v_count integer;
begin
 select count(*) into v_count from public.products;
 if v_count<>1 then raise exception 'Inventory view grant should expose exactly one branch product, got %',v_count; end if;
end;
$rls$;
commit;


-- Staff module permissions must stop granting access when their branch is inactive.
update public.branches
set is_active = false
where id = '20000000-0000-4000-8000-000000000001';

do $inactive_branch$
begin
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'inventory','view','view'
  ) then
    raise exception 'Staff must not retain module access to an inactive branch';
  end if;

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  if not public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'inventory','view','view'
  ) then
    raise exception 'Business admin access behavior changed for an inactive branch';
  end if;
end;
$inactive_branch$;

update public.branches
set is_active = true
where id = '20000000-0000-4000-8000-000000000001';

select 'inactive branch module permission checks passed' as result;


-- POS sale creation and discounts must obey their own nested Sales grants.
do $sales_provisioning$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claim.role','service_role',false);
  v_result:=public.assign_branch_staff_membership(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    'staff',
    '{"view":true,"create":true,"edit":true,"delete":false,"inventory":{"view":true,"create":false,"edit":false,"delete":false,"adjust_stock":true},"sales":{"create":false,"discount":false}}'::jsonb
  );
  if v_result->'permissions'->'sales'->>'create'<>'false'
     or v_result->'permissions'->'sales'->>'discount'<>'false' then
    raise exception 'Staff provisioning did not preserve explicit Sales denials';
  end if;
end;
$sales_provisioning$;

select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);

do $sales_create_denied$
begin
  begin
    perform public.commit_pos_sale(
      '10000000-0000-4000-8000-000000000001',
      gen_random_uuid(),
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','items','[]'::jsonb)
    );
    raise exception 'Unexpected POS sale without sales.create';
  exception when others then
    if sqlerrm<>'Sales create permission required' then raise; end if;
  end;
end;
$sales_create_denied$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{sales,create}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';
update public.products set sale_price=100,purchase_price=50
where id='30000000-0000-4000-8000-000000000001';

do $sales_discount_denied$
begin
  begin
    perform public.commit_pos_sale(
      '10000000-0000-4000-8000-000000000001',
      gen_random_uuid(),
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'items',jsonb_build_array(jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',1)),
        'manual_discount',1
      )
    );
    raise exception 'Unexpected POS discount without sales.discount';
  exception when others then
    if sqlerrm<>'Sales discount permission required' then raise; end if;
  end;
end;
$sales_discount_denied$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{sales,discount}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

do $sales_granted$
declare v_result jsonb;
begin
  v_result:=public.commit_pos_sale(
    '10000000-0000-4000-8000-000000000001',
    gen_random_uuid(),
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'items',jsonb_build_array(jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',1)),
      'manual_discount',1
    )
  );
  if v_result->>'success'<>'true' or v_result->>'discount'<>'1.00' then
    raise exception 'Explicit Sales create and discount grants should allow POS sale';
  end if;
end;
$sales_granted$;

select 'Sales create and discount permission checks passed' as result;


-- Return creation, refund payout confirmation and exchanges are separate grants.
do $sales_lifecycle_denied$
begin
  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
    'sales','create_return','create'
  ) then raise exception 'sales.create_return must default to denied'; end if;
  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
    'sales','confirm_refund_payout','create'
  ) then raise exception 'sales.confirm_refund_payout must default to denied'; end if;
  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
    'sales','create_exchange','create'
  ) then raise exception 'sales.create_exchange must default to denied'; end if;

  begin
    perform public.commit_sales_return(
      '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
    );
    raise exception 'Unexpected return creation without sales.create_return';
  exception when others then
    if sqlerrm<>'Sales return permission required' then raise; end if;
  end;
  begin
    perform public.confirm_sales_return_refund(
      '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','return_id','60000000-0000-4000-8000-000000000001')
    );
    raise exception 'Unexpected refund payout without sales.confirm_refund_payout';
  exception when others then
    if sqlerrm<>'Sales refund payout permission required' then raise; end if;
  end;
  begin
    perform public.commit_sales_exchange(
      '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
    );
    raise exception 'Unexpected exchange without sales.create_exchange';
  exception when others then
    if sqlerrm<>'Sales exchange permission required' then raise; end if;
  end;
end;
$sales_lifecycle_denied$;

-- Only the trusted provisioning RPC may assign the explicit lifecycle grants.
select set_config('request.jwt.claim.role','service_role',false);
do $sales_lifecycle_provisioning$
declare v_result jsonb;
begin
  v_result:=public.assign_branch_staff_membership(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    'staff',
    '{"view":true,"create":true,"edit":true,"delete":false,
      "inventory":{"view":true,"create":false,"edit":false,"delete":false,"adjust_stock":true},
      "sales":{"create":true,"discount":true,"create_return":true,
               "confirm_refund_payout":false,"create_exchange":true}}'::jsonb
  );
  if v_result->'permissions'->'sales'->>'create_return'<>'true'
     or v_result->'permissions'->'sales'->>'confirm_refund_payout'<>'false'
     or v_result->'permissions'->'sales'->>'create_exchange'<>'true' then
    raise exception 'Staff provisioning did not persist independent Sales lifecycle grants';
  end if;
end;
$sales_lifecycle_provisioning$;

select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);

do $sales_lifecycle_granted$
declare v_result jsonb;
begin
  v_result:=public.commit_sales_return(
    '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
    jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
  );
  if v_result->>'success'<>'true' then raise exception 'Explicit sales.create_return grant was not honored'; end if;

  begin
    perform public.confirm_sales_return_refund(
      '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','return_id','60000000-0000-4000-8000-000000000001')
    );
    raise exception 'Unexpected refund payout with explicit deny';
  exception when others then
    if sqlerrm<>'Sales refund payout permission required' then raise; end if;
  end;

  v_result:=public.commit_sales_exchange(
    '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
    jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
  );
  if v_result->>'success'<>'true' then raise exception 'Explicit sales.create_exchange grant was not honored'; end if;
end;
$sales_lifecycle_granted$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{sales,confirm_refund_payout}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

do $refund_payout_granted$
declare v_result jsonb;
begin
  v_result:=public.confirm_sales_return_refund(
    '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
    jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','return_id','60000000-0000-4000-8000-000000000001')
  );
  if v_result->>'success'<>'true' then raise exception 'Explicit refund payout grant was not honored'; end if;
end;
$refund_payout_granted$;

select 'Sales return, refund payout and exchange permission checks passed' as result;
