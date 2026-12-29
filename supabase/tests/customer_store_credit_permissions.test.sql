-- Customer Store Credit permissions must be independently enforced in PostgreSQL.
insert into public.businesses(id) values ('10000000-0000-4000-8000-000000000001');
insert into public.business_admins(business_id,user_id)
 values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
insert into public.branches(id,business_id,name,is_active)
 values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Main',true);
insert into public.business_members(business_id,user_id,role)
 values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','staff');
insert into public.branch_memberships(business_id,branch_id,user_id,role,permissions)
 values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 '40000000-0000-4000-8000-000000000002','staff','{"view":true,"create":true}');

insert into public.customers(id,business_id,branch_id,name,phone,loyalty_points,idempotency_key)
 values ('70000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000001','Test Customer','03000000000',125,
 '80000000-0000-4000-8000-000000000001');

insert into public.customer_store_credits(id,business_id,branch_id,customer_id,remaining)
 values ('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',125.00);
insert into public.customer_store_credit_transactions(business_id,branch_id,credit_id,amount)
 values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 '60000000-0000-4000-8000-000000000001',125.00);

-- Give the same staff user an explicit issue grant in a different business
-- and in an inactive branch. The RPC must still bind the requested branch to
-- the supplied business and reject inactive branches.
insert into public.businesses(id)
 values ('10000000-0000-4000-8000-000000000002');
insert into public.branches(id,business_id,name,is_active)
 values
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Other business',true),
 ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','Inactive branch',false);
insert into public.branch_memberships(business_id,branch_id,user_id,role,permissions)
 values
 ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000002','staff','{"view":true,"customers":{"view_financials":true,"issue_store_credit":true}}'),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003',
  '40000000-0000-4000-8000-000000000002','staff','{"customers":{"issue_store_credit":true}}');

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
select set_config('request.jwt.claim.role','authenticated',false);


-- Customer identity remains readable, but loyalty points and internal
-- idempotency keys are not selectable directly by authenticated clients.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
do $customer_column_default_deny$
declare v_profiles integer;
begin
 if has_column_privilege('authenticated','public.customers','loyalty_points','SELECT') then
  raise exception 'Authenticated role still has direct loyalty_points SELECT';
 end if;
 if has_column_privilege('authenticated','public.customers','idempotency_key','SELECT') then
  raise exception 'Authenticated role still has direct idempotency_key SELECT';
 end if;
 if not has_column_privilege('authenticated','public.customers','name','SELECT') then
  raise exception 'Customer profile name SELECT was removed';
 end if;
 select count(name) into v_profiles from public.customers;
 if v_profiles<>1 then raise exception 'Branch-scoped customer profile should remain readable'; end if;
 begin
  perform loyalty_points from public.customers;
  raise exception 'Customer loyalty points were directly selectable';
 exception when insufficient_privilege then
  null;
 end;
end;
$customer_column_default_deny$;
commit;

-- A legacy branch view grant must not expose store-credit balances or ledger history.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $financial_visibility_default_deny$
declare v_credits integer; v_transactions integer;
begin
 select count(*) into v_credits from public.customer_store_credits;
 select count(*) into v_transactions from public.customer_store_credit_transactions;
 if v_credits<>0 or v_transactions<>0 then
  raise exception 'Customer financial records leaked without customers.view_financials';
 end if;
end;
$financial_visibility_default_deny$;
commit;

do $permission_checks$
declare v_result jsonb;
begin
 if public.has_branch_module_access(
  '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
  'customers','issue_store_credit',null
 ) then raise exception 'Legacy branch create must not grant store credit issue'; end if;

 -- An explicit permission on another business or an inactive branch must not
 -- authorize an operation against the requested business/branch pair.
 begin
  perform public.issue_customer_store_credit(
   '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000002')
  );
  raise exception 'Cross-business branch permission unexpectedly authorized store credit';
 exception when others then
  if sqlerrm<>'Customer store credit issue permission required' then raise; end if;
 end;
 begin
  perform public.issue_customer_store_credit(
   '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000003')
  );
  raise exception 'Inactive branch permission unexpectedly authorized store credit';
 exception when others then
  if sqlerrm<>'Customer store credit issue permission required' then raise; end if;
 end;

 begin
  perform public.issue_customer_store_credit(
   '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
  );
  raise exception 'Unexpected store credit issue without customers.issue_store_credit';
 exception when others then
  if sqlerrm<>'Customer store credit issue permission required' then raise; end if;
 end;

 begin
  perform public.redeem_customer_store_credit(
   '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
  );
  raise exception 'Unexpected store credit redemption without customers.redeem_store_credit';
 exception when others then
  if sqlerrm<>'Customer store credit redemption permission required' then raise; end if;
 end;

 update public.branch_memberships
 set permissions=jsonb_build_object('create',true,'customers',jsonb_build_object('issue_store_credit',true,'redeem_store_credit',false))
 where branch_id='20000000-0000-4000-8000-000000000001'
   and user_id='40000000-0000-4000-8000-000000000002';
 begin
  perform public.issue_customer_store_credit(
   '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
  );
  raise exception 'Store credit issue must require customer financial view';
 exception when others then
  if sqlerrm<>'Customer store credit issue permission required' then raise; end if;
 end;
 update public.branch_memberships
 set permissions=jsonb_build_object('create',true,'customers',jsonb_build_object('view_financials',true,'issue_store_credit',true,'redeem_store_credit',false))
 where branch_id='20000000-0000-4000-8000-000000000001'
   and user_id='40000000-0000-4000-8000-000000000002';

 v_result:=public.issue_customer_store_credit(
  '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
  jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
 );
 if v_result->>'success'<>'true' or v_result->>'action'<>'issue' then
  raise exception 'Explicit store credit issue grant should be accepted';
 end if;

 begin
  perform public.redeem_customer_store_credit(
   '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
   jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
  );
  raise exception 'Issue permission must not imply redemption';
 exception when others then
  if sqlerrm<>'Customer store credit redemption permission required' then raise; end if;
 end;

 update public.branch_memberships
 set permissions=jsonb_set(permissions,'{customers,redeem_store_credit}','true'::jsonb,true)
 where branch_id='20000000-0000-4000-8000-000000000001'
   and user_id='40000000-0000-4000-8000-000000000002';

 v_result:=public.redeem_customer_store_credit(
  '10000000-0000-4000-8000-000000000001',gen_random_uuid(),
  jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001')
 );
 if v_result->>'success'<>'true' or v_result->>'action'<>'redeem' then
  raise exception 'Explicit store credit redemption grant should be accepted';
 end if;

 if has_function_privilege('authenticated',
   'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)','EXECUTE') then
  raise exception 'Authenticated users must not execute staff provisioning';
 end if;
 if not has_function_privilege('service_role',
   'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)','EXECUTE') then
  raise exception 'Service role must retain staff provisioning access';
 end if;
end;
$permission_checks$;

-- The trusted provisioning RPC must preserve both independent actions.
select set_config('request.jwt.claim.role','service_role',false);
do $provisioning$
declare v_result jsonb;
begin
 v_result:=public.assign_branch_staff_membership(
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',
  'staff',
  '{"view":true,"create":true,"edit":false,"delete":false,
    "customers":{"view_financials":true,"issue_store_credit":true,"redeem_store_credit":false}}'::jsonb
 );
 if v_result->'permissions'->'customers'->>'view_financials'<>'true'
    or v_result->'permissions'->'customers'->>'issue_store_credit'<>'true'
    or v_result->'permissions'->'customers'->>'redeem_store_credit'<>'false' then
  raise exception 'Staff provisioning did not preserve Customer financial visibility and separate Store Credit actions';
 end if;
 begin
  perform public.assign_branch_staff_membership(
   '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001',
   '40000000-0000-4000-8000-000000000002',
   'staff',
   '{"view":true,"create":true,"customers":{"issue_store_credit":true,"admin_override":true}}'::jsonb
  );
  raise exception 'Unknown Customer Store Credit action must be rejected';
 exception when others then
  if position('Invalid Customer Store Credit permission' in sqlerrm)=0 then raise; end if;
 end;
end;
$provisioning$;

select set_config('request.jwt.claim.role','authenticated',false);
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $financial_visibility_granted$
declare v_credits integer; v_transactions integer;
begin
 select count(*) into v_credits from public.customer_store_credits;
 select count(*) into v_transactions from public.customer_store_credit_transactions;
 if v_credits<>1 or v_transactions<>1 then
  raise exception 'Explicit customers.view_financials grant did not expose branch financial records';
 end if;
end;
$financial_visibility_granted$;
commit;

select 'Customer Store Credit PostgreSQL permission checks passed' as result;