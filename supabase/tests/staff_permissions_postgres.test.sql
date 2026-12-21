-- Execute against the disposable fixture after applying the staff permissions migration.

insert into public.businesses(id)
values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002');

insert into public.branches(id,business_id,name,is_active) values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Main',true),
  ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Other Business Branch',true);

insert into public.business_members(business_id,user_id,role)
values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','admin');

-- Provision a staff assignment using the service-role-only RPC.
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
select set_config('request.jwt.claim.role','service_role',false);
select public.assign_branch_staff_membership(
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',
  'staff',
  '{"branches":{"view":true},"sales":{"view":true,"create":true},"inventory":{"view":true}}'::jsonb
);

do $test$
declare
  v_ok boolean;
  v_definition text;
  v_count integer;
begin
  -- Staff may perform only explicitly granted module/actions.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  perform set_config('request.jwt.claim.role','authenticated',false);

  if not public.has_branch_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'sales.create'
  ) then raise exception 'Explicit sales.create grant was denied'; end if;

  -- POS voucher redemption requires both vouchers.view and vouchers.redeem,
  -- independently of the staff member's sales.create grant.
  v_ok:=false;
  begin
    perform public.commit_pos_sale(
      '10000000-0000-4000-8000-000000000001',
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','voucher_code','WELCOME10')
    );
    raise exception 'POS voucher redemption succeeded without voucher grants';
  exception when others then
    if sqlerrm='POS voucher redemption succeeded without voucher grants' then raise; end if;
    if position('Voucher redemption permission required' in sqlerrm)=0 then raise; end if;
    v_ok:=true;
  end;
  if not v_ok then raise exception 'Missing voucher grants were not rejected'; end if;

  update public.branch_memberships
  set permissions='{"branches":{"view":true},"sales":{"view":true,"create":true},"vouchers":{"view":true}}'::jsonb
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001'
    and user_id='40000000-0000-4000-8000-000000000002';
  v_ok:=false;
  begin
    perform public.commit_pos_sale(
      '10000000-0000-4000-8000-000000000001',
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','voucher_code','WELCOME10')
    );
    raise exception 'POS voucher redemption succeeded without vouchers.redeem';
  exception when others then
    if sqlerrm='POS voucher redemption succeeded without vouchers.redeem' then raise; end if;
    if position('Voucher redemption permission required' in sqlerrm)=0 then raise; end if;
    v_ok:=true;
  end;
  if not v_ok then raise exception 'Missing vouchers.redeem grant was not rejected'; end if;

  update public.branch_memberships
  set permissions='{"branches":{"view":true},"sales":{"view":true,"create":true},"vouchers":{"redeem":true}}'::jsonb
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001'
    and user_id='40000000-0000-4000-8000-000000000002';
  v_ok:=false;
  begin
    perform public.commit_pos_sale(
      '10000000-0000-4000-8000-000000000001',
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','voucher_code','WELCOME10')
    );
    raise exception 'POS voucher redemption succeeded without vouchers.view';
  exception when others then
    if sqlerrm='POS voucher redemption succeeded without vouchers.view' then raise; end if;
    if position('Voucher redemption permission required' in sqlerrm)=0 then raise; end if;
    v_ok:=true;
  end;
  if not v_ok then raise exception 'Missing vouchers.view grant was not rejected'; end if;

  update public.branch_memberships
  set permissions='{"branches":{"view":true},"sales":{"view":true,"create":true},"vouchers":{"view":true,"redeem":true}}'::jsonb
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001'
    and user_id='40000000-0000-4000-8000-000000000002';
  perform public.commit_pos_sale(
    '10000000-0000-4000-8000-000000000001',
    jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','voucher_code','WELCOME10')
  );

  if public.has_branch_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'sales.delete'
  ) then raise exception 'Unassigned sales.delete grant was allowed'; end if;

  -- A valid membership must not authorize a branch owned by another business.
  if public.has_branch_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002',
    'sales.view'
  ) then raise exception 'Cross-business branch ID was accepted'; end if;
  if public.has_branch_access(
    '10000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    'sales.view'
  ) then raise exception 'Mismatched business/branch pair was accepted'; end if;

  -- An inactive branch immediately denies staff access even while membership remains active.
  update public.branches set is_active=false
  where id='20000000-0000-4000-8000-000000000001';
  if public.has_branch_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'sales.view'
  ) then raise exception 'Inactive branch retained staff access'; end if;
  update public.branches set is_active=true
  where id='20000000-0000-4000-8000-000000000001';

  if public.has_branch_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'create'
  ) then raise exception 'Legacy generic create permission was allowed'; end if;

  -- Legacy flat JSON permissions must never be promoted to module grants.
  update public.branch_memberships
  set permissions='{"create":true}'::jsonb
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001'
    and user_id='40000000-0000-4000-8000-000000000002';
  if public.has_branch_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'sales.create'
  ) then raise exception 'Legacy flat permissions were accepted as nested grants'; end if;

  -- Restore valid grants for the admin update tests.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claim.role','authenticated',false);
  perform public.update_branch_staff_membership(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    'manager',
    '{"branches":{"view":true},"sales":{"view":true,"create":true,"delete":true}}'::jsonb,
    true
  );

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  if not public.has_branch_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'sales.delete'
  ) then raise exception 'Admin-updated sales.delete grant was not applied'; end if;

  -- Deactivation must immediately remove all staff access.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform public.update_branch_staff_membership(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    'manager',
    '{"branches":{"view":true},"sales":{"view":true,"create":true,"delete":true}}'::jsonb,
    false
  );
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  if public.has_branch_access(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'sales.view'
  ) then raise exception 'Deactivated branch staff retained access'; end if;

  -- A staff user cannot edit their own or another staff member's permissions.
  begin
    perform public.update_branch_staff_membership(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000002',
      'manager',
      '{"branches":{"view":true},"sales":{"view":true,"create":true}}'::jsonb,
      true
    );
    raise exception 'Non-admin staff permission update unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Non-admin staff permission update unexpectedly succeeded' then raise; end if;
    if position('Only a business admin can update staff permissions' in sqlerrm)=0 then raise; end if;
  end;

  -- Staff provisioning must never downgrade an existing business administrator.
  insert into public.business_members(business_id,user_id,role)
  values (
    '10000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000003',
    'admin'
  );
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claim.role','service_role',false);
  begin
    perform public.assign_branch_staff_membership(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000003',
      'staff',
      '{"branches":{"view":true},"sales":{"view":true}}'::jsonb
    );
    raise exception 'Existing business administrator was downgraded to staff';
  exception when others then
    if sqlerrm = 'Existing business administrator was downgraded to staff' then raise; end if;
    if position('administrator membership' in sqlerrm)=0 then raise; end if;
  end;
  if (select role from public.business_members
      where business_id='10000000-0000-4000-8000-000000000001'
        and user_id='40000000-0000-4000-8000-000000000003') <> 'admin' then
    raise exception 'Existing business administrator role changed after rejected provisioning';
  end if;
  perform set_config('request.jwt.claim.role','authenticated',false);

  -- Direct writes to branch_memberships must be revoked from authenticated.
  if has_table_privilege('authenticated','public.branch_memberships','INSERT')
     or has_table_privilege('authenticated','public.branch_memberships','UPDATE')
     or has_table_privilege('authenticated','public.branch_memberships','DELETE') then
    raise exception 'Authenticated branch membership direct write privilege remains';
  end if;

  -- RLS policies and SECURITY DEFINER functions must contain exact module grants.
  select qual into v_definition from pg_policies
  where schemaname='public' and tablename='products' and policyname='fixture_branch_access';
  if v_definition not like '%inventory.view%' then
    raise exception 'Products RLS policy was not changed to inventory.view: %', v_definition;
  end if;

  select with_check into v_definition from pg_policies
  where schemaname='public' and tablename='sale_payments' and policyname='fixture_branch_access';
  if v_definition not like '%customers.collect_payment%' then
    raise exception 'Sale payment policy was not changed to customers.collect_payment: %', v_definition;
  end if;

  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='commit_pos_sale';
  if position('sales.discount' in v_definition)=0
     or position('vouchers.view' in v_definition)=0
     or position('vouchers.redeem' in v_definition)=0 then
    raise exception 'POS discount/voucher checks were not installed';
  end if;

  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='create_cash_register_request';
  if position('cash_register.request_cash_in' in v_definition)=0
     or position('cash_register.request_cash_out' in v_definition)=0 then
    raise exception 'Cash-in/cash-out action split was not installed';
  end if;

  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='create_cash_opening_balance';
  if position('cash_register.opening_balance' in v_definition)=0 then
    raise exception 'Cash opening balance permission check was not installed';
  end if;

  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='close_cash_register_day';
  if position('cash_register.close_day' in v_definition)=0 then
    raise exception 'Cash register close-day permission check was not installed';
  end if;

  -- Invalid permission matrices are rejected before staff membership creation.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claim.role','service_role',false);
  -- The provisioning RPC must reject a branch that belongs to another business.
  begin
    perform public.assign_branch_staff_membership(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000006',
      'staff',
      '{"branches":{"view":true},"sales":{"view":true}}'::jsonb
    );
    raise exception 'Cross-business branch provisioning unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Cross-business branch provisioning unexpectedly succeeded' then raise; end if;
    if position('Active branch not found in this business' in sqlerrm)=0 then raise; end if;
  end;

  begin
    perform public.assign_branch_staff_membership(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000003',
      'staff',
      '{"branches":{"view":true},"sales":{"create":"true"}}'::jsonb
    );
    raise exception 'Non-boolean permission grant unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Non-boolean permission grant unexpectedly succeeded' then raise; end if;
    if position('non-boolean grant' in sqlerrm)=0 then raise; end if;
  end;

  begin
    perform public.assign_branch_staff_membership(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000004',
      'staff',
      '{"branches":{"view":false},"sales":{"view":true}}'::jsonb
    );
    raise exception 'Missing branches.view grant unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Missing branches.view grant unexpectedly succeeded' then raise; end if;
    if position('Branch view permission is required' in sqlerrm)=0 then raise; end if;
  end;

  perform set_config('request.jwt.claim.role','authenticated',false);
  begin
    perform public.assign_branch_staff_membership(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000005',
      'staff',
      '{"branches":{"view":true}}'::jsonb
    );
    raise exception 'Authenticated direct provisioning unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Authenticated direct provisioning unexpectedly succeeded' then raise; end if;
    if position('Service role required' in sqlerrm)=0 then raise; end if;
  end;
end;
$test$;

select 'staff permission PostgreSQL integration checks passed' as result;
