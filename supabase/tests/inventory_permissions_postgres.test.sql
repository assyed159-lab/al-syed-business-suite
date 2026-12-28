-- Inventory permission and stock-audit integration tests.
insert into public.businesses(id) values ('10000000-0000-4000-8000-000000000001');
insert into public.business_admins(business_id,user_id)
 values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
insert into public.branches(id,business_id,name,is_active) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Main',true);
insert into public.branches(id,business_id,name,is_active) values
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Unassigned Branch',true);
insert into public.vouchers(business_id,branch_id,code) values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','OTHERBRANCH');
insert into public.voucher_redemptions(business_id,branch_id,voucher_id,sale_id,code)
select business_id,branch_id,id,gen_random_uuid(),code from public.vouchers where code='OTHERBRANCH';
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




-- Purchase, expense and customer/supplier payment actions require their own nested grants.
do $financial_provisioning$
declare v_result jsonb;
begin
 perform set_config('request.jwt.claim.role','service_role',false);
 v_result:=public.assign_branch_staff_membership(
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',
  'staff',
  '{"view":true,"create":true,"edit":true,"delete":false,
    "inventory":{"view":true,"create":false,"edit":false,"delete":false,"adjust_stock":false},
    "sales":{"create":true,"discount":true},
    "purchases":{"create":false},"expenses":{"create":false},
    "supplier_payments":{"create":false},"customer_payments":{"create":false}}'::jsonb
 );
 if v_result->'permissions'->'purchases'->>'create'<>'false'
    or v_result->'permissions'->'expenses'->>'create'<>'false'
    or v_result->'permissions'->'supplier_payments'->>'create'<>'false'
    or v_result->'permissions'->'customer_payments'->>'create'<>'false' then
  raise exception 'Financial module provisioning did not preserve explicit denials';
 end if;
end;
$financial_provisioning$;

select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);

do $financial_denials$
begin
 begin
  perform public.commit_purchase('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','paid',0));
  raise exception 'Unexpected purchase without purchases.create';
 exception when others then
  if sqlerrm<>'Purchase create permission required' then raise; end if;
 end;
 begin
  perform public.commit_expense('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001'));
  raise exception 'Unexpected expense without expenses.create';
 exception when others then
  if sqlerrm<>'Expense create permission required' then raise; end if;
 end;
 begin
  perform public.commit_supplier_payment('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001'));
  raise exception 'Unexpected supplier payment without supplier_payments.create';
 exception when others then
  if sqlerrm<>'Supplier payment create permission required' then raise; end if;
 end;
 begin
  perform public.commit_customer_payment('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001'));
  raise exception 'Unexpected customer payment without customer_payments.create';
 exception when others then
  if sqlerrm<>'Customer payment create permission required' then raise; end if;
 end;
end;
$financial_denials$;

update public.branch_memberships set permissions=
 jsonb_set(jsonb_set(jsonb_set(jsonb_set(permissions,
  '{purchases,create}','true'::jsonb,true),
  '{expenses,create}','true'::jsonb,true),
  '{supplier_payments,create}','true'::jsonb,true),
  '{customer_payments,create}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
 and user_id='40000000-0000-4000-8000-000000000002';

do $financial_grants$
declare v_result jsonb;
begin
 v_result:=public.commit_purchase('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
  jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','paid',0));
 if v_result->>'success'<>'true' then raise exception 'Explicit purchases.create grant was not honored'; end if;
 v_result:=public.commit_purchase('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
  jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','paid',10));
 if v_result->>'success'<>'true' then raise exception 'Explicit supplier_payments.create grant should allow initial purchase payment'; end if;
 v_result:=public.commit_expense('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
  jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001'));
 if v_result->>'success'<>'true' then raise exception 'Explicit expenses.create grant was not honored'; end if;
 v_result:=public.commit_supplier_payment('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
  jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001'));
 if v_result->>'success'<>'true' then raise exception 'Explicit supplier_payments.create grant was not honored'; end if;
 v_result:=public.commit_customer_payment('10000000-0000-4000-8000-000000000001',gen_random_uuid(),
  jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001'));
 if v_result->>'success'<>'true' then raise exception 'Explicit customer_payments.create grant was not honored'; end if;
end;
$financial_grants$;

select 'purchase, expense and payment permission checks passed' as result;



-- Cash-in, cash-out, approve and reject are four independent staff permissions.
do $cash_permission_provisioning$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claim.role','service_role',false);
  v_result:=public.assign_branch_staff_membership(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    'staff',
    '{"view":true,"create":true,"edit":false,"delete":false,
      "inventory":{"view":true,"create":false,"edit":false,"delete":false,"adjust_stock":false},
      "sales":{"create":true,"discount":false,"create_return":false,"confirm_refund_payout":false,"create_exchange":false},
      "cash_register":{"view":true,"request_cash_in":true,"request_cash_out":false,"approve":false,"reject":false}}'::jsonb
  );
  if v_result->'permissions'->'cash_register'->>'view'<>'true'
     or v_result->'permissions'->'cash_register'->>'request_cash_in'<>'true'
     or v_result->'permissions'->'cash_register'->>'request_cash_out'<>'false'
     or v_result->'permissions'->'cash_register'->>'approve'<>'false'
     or v_result->'permissions'->'cash_register'->>'reject'<>'false' then
    raise exception 'Cash Register grants were not independently persisted';
  end if;
end;
$cash_permission_provisioning$;

select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);

do $cash_request_denied$
begin
  begin
    perform public.create_cash_register_request(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      'cash_out',100,'Test cash out',null
    );
    raise exception 'Unexpected cash-out request without cash_register.request_cash_out';
  exception when others then
    if sqlerrm<>'Cash Register request permission required' then raise; end if;
  end;
end;
$cash_request_denied$;

do $cash_request_granted$
declare v_result jsonb;
begin
  v_result:=public.create_cash_register_request(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'cash_in',250,'Cash received test',null
  );
  if v_result->>'success'<>'true' or v_result->>'status'<>'pending' then
    raise exception 'Explicit cash-in request grant was not honored';
  end if;
  perform set_config('al_syed.test_cash_request_id',v_result->>'request_id',false);
end;
$cash_request_granted$;

do $cash_approval_denied$
declare v_request_id uuid;
begin
  v_request_id:=current_setting('al_syed.test_cash_request_id')::uuid;
  begin
    perform public.review_cash_register_request(
      '10000000-0000-4000-8000-000000000001',v_request_id,'approved',''
    );
    raise exception 'Unexpected approval without cash_register.approve';
  exception when others then
    if sqlerrm<>'Cash Register review permission required' then raise; end if;
  end;
end;
$cash_approval_denied$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{cash_register,approve}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

do $cash_approval_granted$
declare v_request_id uuid; v_result jsonb; v_count integer;
begin
  v_request_id:=current_setting('al_syed.test_cash_request_id')::uuid;
  v_result:=public.review_cash_register_request(
    '10000000-0000-4000-8000-000000000001',v_request_id,'approved','Approved by authorized manager'
  );
  if v_result->>'success'<>'true' or v_result->>'status'<>'approved' then
    raise exception 'Explicit cash approval grant was not honored';
  end if;
  select count(*) into v_count from public.cash_ledger_entries
  where source_table='cash_register_transactions' and source_id=v_request_id;
  if v_count<>1 then raise exception 'Cash approval must create exactly one ledger entry'; end if;
end;
$cash_approval_granted$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{cash_register,request_cash_out}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

do $cash_rejection_denied$
declare v_result jsonb;
begin
  v_result:=public.create_cash_register_request(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'cash_out',75,'Test cash out for rejection',null
  );
  begin
    perform public.review_cash_register_request(
      '10000000-0000-4000-8000-000000000001',(v_result->>'request_id')::uuid,'rejected',''
    );
    raise exception 'Unexpected rejection without cash_register.reject';
  exception when others then
    if sqlerrm<>'Cash Register review permission required' then raise; end if;
  end;
end;
$cash_rejection_denied$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{cash_register,reject}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

do $cash_rejection_granted$
declare v_request_id uuid; v_result jsonb;
begin
  select id into v_request_id from public.cash_register_transactions
  where transaction_type='cash_out' and status='pending' order by created_at desc limit 1;
  v_result:=public.review_cash_register_request(
    '10000000-0000-4000-8000-000000000001',v_request_id,'rejected','Not approved'
  );
  if v_result->>'success'<>'true' or v_result->>'status'<>'rejected' then
    raise exception 'Explicit cash rejection grant was not honored';
  end if;
  if exists(select 1 from public.cash_ledger_entries where source_id=v_request_id) then
    raise exception 'Rejected cash request must not create a ledger entry';
  end if;
end;
$cash_rejection_granted$;

select 'Cash Register permission PostgreSQL integration checks passed' as result;


-- Reports page and export grants are independent and denied by default.
do $reports_permission_provisioning$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claim.role','service_role',false);
  v_result:=public.assign_branch_staff_membership(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    'staff',
    '{"view":true,"create":true,"edit":false,"delete":false,
      "inventory":{"view":true,"create":false,"edit":false,"delete":false,"adjust_stock":false},
      "sales":{"create":true,"discount":false,"create_return":false,"confirm_refund_payout":false,"create_exchange":false},
      "cash_register":{"view":false,"request_cash_in":false,"request_cash_out":false,"approve":false,"reject":false},
      "reports":{"view":true,"export":false}}'::jsonb
  );
  if v_result->'permissions'->'reports'->>'view'<>'true'
     or v_result->'permissions'->'reports'->>'export'<>'false' then
    raise exception 'Reports view/export grants were not independently persisted';
  end if;
end;
$reports_permission_provisioning$;

select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);

do $reports_access$
begin
  if not public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'reports','view',null
  ) then
    raise exception 'Explicit reports.view grant was not honored';
  end if;
  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'reports','export',null
  ) then
    raise exception 'reports.export must remain denied when only reports.view is granted';
  end if;
end;
$reports_access$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{reports,view}','false'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

do $reports_view_denied$
begin
  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'reports','view',null
  ) then
    raise exception 'Reports page access remained enabled after explicit reports.view denial';
  end if;
end;
$reports_view_denied$;

select 'Reports view and export authorization checks passed' as result;


-- Legacy top-level create grants must not imply any newly introduced module grants.
do $new_module_default_deny$
begin
  update public.branch_memberships
  set permissions='{"view":true,"create":true,"edit":true,"delete":false}'::jsonb
  where branch_id='20000000-0000-4000-8000-000000000001'
    and user_id='40000000-0000-4000-8000-000000000002';
  if public.has_branch_module_access('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','purchases','create','create')
     or public.has_branch_module_access('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','expenses','create','create')
     or public.has_branch_module_access('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','supplier_payments','create','create')
     or public.has_branch_module_access('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','customer_payments','create','create')
     or public.has_branch_module_access('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','cash_register','request_cash_in','create') then
    raise exception 'Legacy create permission leaked into a new staff module';
  end if;
end;
$new_module_default_deny$;

select 'new module default-deny regression checks passed' as result;


-- Cash Register SELECT visibility is controlled by cash_register.view.
update public.branch_memberships
set permissions=permissions || jsonb_build_object('cash_register',jsonb_build_object('view',false))
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $cash_view_denied$
declare v_count integer;
begin
  select count(*) into v_count from public.cash_register_transactions
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001';
  if v_count<>0 then raise exception 'Cash Register rows visible without cash_register.view'; end if;
end;
$cash_view_denied$;
commit;

update public.branch_memberships
set permissions=jsonb_set(
  permissions || jsonb_build_object('cash_register',jsonb_build_object('view',true)),
  '{view}','false'::jsonb,true
)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $cash_view_granted$
declare v_count integer;
begin
  select count(*) into v_count from public.cash_register_transactions
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001';
  if v_count=0 then raise exception 'Explicit cash_register.view grant did not expose branch requests'; end if;
end;
$cash_view_granted$;
commit;

select 'Cash Register view RLS checks passed' as result;


-- Voucher permissions are independently persisted and enforced by RLS and POS RPCs.
do $voucher_permission_provisioning$
declare v_result jsonb;
begin
  perform set_config('request.jwt.claim.role','service_role',false);
  begin
    perform public.assign_branch_staff_membership(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000002',
      'staff',
      '{"view":true,"create":true,"edit":false,"delete":false,
        "vouchers":{"view":true,"create":false,"edit":false,"delete":false,"redeem":false,"purge":true}}'::jsonb
    );
    raise exception 'Unexpected acceptance of unknown voucher permission';
  exception when others then
    if sqlerrm <> 'Invalid Voucher permission' then raise; end if;
  end;

  v_result:=public.assign_branch_staff_membership(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    'staff',
    '{"view":true,"create":true,"edit":false,"delete":false,
      "sales":{"create":true,"discount":false,"create_return":false,"confirm_refund_payout":false,"create_exchange":false},
      "vouchers":{"view":true,"create":false,"edit":false,"delete":false,"redeem":false}}'::jsonb
  );
  if v_result->'permissions'->'vouchers'->>'view'<>'true'
     or v_result->'permissions'->'vouchers'->>'create'<>'false'
     or v_result->'permissions'->'vouchers'->>'redeem'<>'false' then
    raise exception 'Voucher permissions were not independently persisted';
  end if;
end;
$voucher_permission_provisioning$;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $voucher_view_and_default_deny$
declare v_count integer;
begin
  if not public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001','vouchers','view',null
  ) then raise exception 'Explicit vouchers.view grant was not honored'; end if;
  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002','vouchers','view',null
  ) then raise exception 'A voucher grant must not cross into an unassigned branch'; end if;
  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001','vouchers','create',null
  ) then raise exception 'vouchers.create must default deny'; end if;
  select count(*) into v_count from public.vouchers;
  if v_count<>1 then raise exception 'Voucher view grant should expose only the assigned branch voucher'; end if;
  select count(*) into v_count from public.voucher_redemptions;
  if v_count<>1 then raise exception 'Voucher view grant should expose branch redemption history'; end if;
end;
$voucher_view_and_default_deny$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $voucher_create_denied$
begin
  begin
    insert into public.vouchers(business_id,branch_id,code)
    values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','DENIED1');
    raise exception 'Unexpected voucher insert without vouchers.create';
  exception when insufficient_privilege then
    null;
  end;
end;
$voucher_create_denied$;
commit;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{vouchers,create}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
insert into public.vouchers(business_id,branch_id,code)
values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','CREATE1');
commit;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{vouchers,edit}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $voucher_edit_granted$
declare v_count integer;
begin
  update public.vouchers set is_active=false
  where business_id='10000000-0000-4000-8000-000000000001' and code='CREATE1';
  get diagnostics v_count = row_count;
  if v_count<>1 then raise exception 'Voucher edit grant did not authorize the update'; end if;
end;
$voucher_edit_granted$;
do $voucher_delete_denied$
declare v_count integer;
begin
  delete from public.vouchers where code='CREATE1';
  get diagnostics v_count = row_count;
  if v_count<>0 then raise exception 'Voucher delete succeeded without vouchers.delete'; end if;
end;
$voucher_delete_denied$;
commit;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{vouchers,redeem}','false'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

do $voucher_redemption_denied$
begin
  begin
    perform public.commit_pos_sale(
      '10000000-0000-4000-8000-000000000001',
      '50000000-0000-4000-8000-000000000001',
      '{"branch_id":"20000000-0000-4000-8000-000000000001","voucher_code":"STAFF10"}'::jsonb
    );
    raise exception 'Unexpected voucher redemption without vouchers.redeem';
  exception when others then
    if sqlerrm <> 'Voucher redeem permission required' then raise; end if;
  end;
end;
$voucher_redemption_denied$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{vouchers,redeem}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

do $voucher_redemption_granted$
declare v_result jsonb;
begin
  v_result:=public.commit_pos_sale(
    '10000000-0000-4000-8000-000000000001',
    '50000000-0000-4000-8000-000000000002',
    '{"branch_id":"20000000-0000-4000-8000-000000000001","voucher_code":"STAFF10"}'::jsonb
  );
  if v_result->>'success'<>'true' then raise exception 'Explicit vouchers.redeem grant was not honored'; end if;
end;
$voucher_redemption_granted$;

update public.branch_memberships
set permissions=jsonb_set(permissions,'{vouchers,delete}','true'::jsonb,true)
where branch_id='20000000-0000-4000-8000-000000000001'
  and user_id='40000000-0000-4000-8000-000000000002';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
delete from public.vouchers where code='CREATE1';
commit;

select 'Voucher module permission PostgreSQL integration checks passed' as result;
