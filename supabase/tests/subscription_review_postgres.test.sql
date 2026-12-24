-- Run after the subscription fixture and migrations 045–048.
-- All rows and users are synthetic and confined to disposable PostgreSQL.

insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
values
 ('40000000-0000-4000-8000-000000000001','online-owner@example.test',
  '{"onboarding_type":"business_owner","full_name":"Test Owner","business_name":"Test Shop","group_name":"Al Syed Group"}'::jsonb,
  '{}'::jsonb),
 ('40000000-0000-4000-8000-000000000002','platform-admin@example.test',
  '{"full_name":"Test Platform Reviewer"}'::jsonb,
  '{"platform_admin":true}'::jsonb),
 ('40000000-0000-4000-8000-000000000003','staff@example.test',
  '{"full_name":"Test Staff"}'::jsonb,
  '{}'::jsonb);

do $onboarding$
declare
  v_business_id uuid;
  v_group_id uuid;
  v_count integer;
begin
  select id,group_id into v_business_id,v_group_id
  from public.businesses where name='Test Shop';
  if v_business_id is null or v_group_id is null then
    raise exception 'Owner signup did not provision the group and business';
  end if;
  if not exists(select 1 from public.business_group_members
      where group_id=v_group_id and user_id='40000000-0000-4000-8000-000000000001' and role='owner') then
    raise exception 'Owner group membership was not provisioned';
  end if;
  if not exists(select 1 from public.business_members
      where business_id=v_business_id and user_id='40000000-0000-4000-8000-000000000001' and role='admin') then
    raise exception 'Business admin membership was not provisioned';
  end if;
  if not exists(select 1 from public.branches
      where business_id=v_business_id and code='MAIN' and is_default and is_active) then
    raise exception 'Default Main Branch was not provisioned';
  end if;
  if not exists(select 1 from public.business_settings
      where business_id=v_business_id and currency='PKR' and date_format='DD/MM/YYYY') then
    raise exception 'PKR business settings were not provisioned';
  end if;
  if not exists(select 1 from public.business_subscriptions
      where business_id=v_business_id and status='trialing'
        and trial_ends_at > now() + interval '13 days'
        and trial_ends_at <= now() + interval '15 days'
        and max_devices=1) then
    raise exception 'A 14-day trial was not provisioned';
  end if;
  select count(*) into v_count from public.businesses;
  if v_count <> 1 then raise exception 'Unexpected extra business was provisioned'; end if;
end;
$onboarding$;

-- Manual shop registration uses a separate Auth invitation and the same core
-- business, branch, membership, settings, subscription and payment tables.
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
values (
  '40000000-0000-4000-8000-000000000004',
  'manual-owner@example.test',
  jsonb_build_object(
    'full_name','Manual Owner',
    'business_name','Manual Test Shop',
    'onboarding_type','manual_shop_owner',
    'manual_registration_request_id','70000000-0000-4000-8000-000000000001'
  ),
  '{}'::jsonb
);

do $manual_registration$
declare
  v_result jsonb;
  v_replay jsonb;
  v_business_id uuid;
  v_payment_id uuid;
  v_list jsonb;
  v_action jsonb;
  v_renew_request uuid := '70000000-0000-4000-8000-000000000002';
  v_payment_count integer;
  v_audit_count integer;
  v_legacy_business_id uuid;
begin
  if has_table_privilege('authenticated','public.platform_admin_audit_logs','SELECT')
     or has_table_privilege('authenticated','public.platform_admin_audit_logs','INSERT') then
    raise exception 'Authenticated users have direct access to platform admin audit logs';
  end if;
  if not has_table_privilege('service_role','public.platform_admin_audit_logs','INSERT')
     or not has_table_privilege('service_role','public.platform_admin_audit_logs','SELECT') then
    raise exception 'Service role must be able to read and append platform admin audit logs';
  end if;
  if has_table_privilege('service_role','public.platform_admin_audit_logs','UPDATE')
     or has_table_privilege('service_role','public.platform_admin_audit_logs','DELETE')
     or has_table_privilege('service_role','public.platform_admin_audit_logs','TRUNCATE') then
    raise exception 'Service role must not be able to modify or erase platform admin audit evidence';
  end if;
  if has_function_privilege('authenticated',
    'public.platform_admin_register_shop(uuid,uuid,uuid,text,text,text,text,text,text,integer,text,numeric,text,text)','EXECUTE') then
    raise exception 'Authenticated users can execute manual shop registration';
  end if;

  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  v_result := public.platform_admin_register_shop(
    '70000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    '40000000-0000-4000-8000-000000000004',
    'Manual Test Shop','Manual Owner','manual-owner@example.test',
    '+923001234567','Main Road, Sahiwal',
    'pro',90,'jazzcash',15000,'JC-MAN-0001','Offline registration received via JazzCash'
  );
  if v_result->>'success'<>'true' or v_result->>'replayed'<>'false'
     or v_result->>'registration_source'<>'manual' or v_result->>'status'<>'active' then
    raise exception 'Manual registration did not create an active shop: %',v_result;
  end if;
  v_business_id := (v_result->>'business_id')::uuid;
  v_payment_id := (v_result->>'payment_id')::uuid;

  if not exists(select 1 from public.businesses
      where id=v_business_id and registration_source='manual'
        and registration_request_id='70000000-0000-4000-8000-000000000001') then
    raise exception 'Manual registration source/request ID was not stored';
  end if;
  if not exists(select 1 from public.business_settings
      where business_id=v_business_id and owner_name='Manual Owner'
        and phone='+923001234567' and address='Main Road, Sahiwal'
        and registration_notes='Offline registration received via JazzCash') then
    raise exception 'Manual owner contact or registration notes were not stored';
  end if;
  if not exists(select 1 from public.business_subscriptions
      where business_id=v_business_id and plan_code='pro' and status='active'
        and max_devices=1 and current_period_ends_at>now()+interval '89 days') then
    raise exception 'Manual shop did not receive the paid subscription period';
  end if;
  if not exists(select 1 from public.business_subscription_payments
      where id=v_payment_id and business_id=v_business_id and payment_method='jazzcash'
        and amount=15000 and payment_reference='JC-MAN-0001' and status='approved'
        and reviewed_by='40000000-0000-4000-8000-000000000002') then
    raise exception 'Manual cash payment was not recorded as approved';
  end if;
  if not exists(select 1 from public.business_group_members
      where group_id=(select group_id from public.businesses where id=v_business_id)
        and user_id='40000000-0000-4000-8000-000000000004' and role='owner')
     or not exists(select 1 from public.business_members
      where business_id=v_business_id and user_id='40000000-0000-4000-8000-000000000004' and role='admin')
     or not exists(select 1 from public.branches
      where business_id=v_business_id and code='MAIN' and is_default and is_active) then
    raise exception 'Manual owner membership or default branch was not provisioned';
  end if;

  -- New owner membership is isolated to its own business.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000004',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  if not public.is_business_member(v_business_id)
     or public.is_business_member((select id from public.businesses where name='Test Shop')) then
    raise exception 'Manual shop owner membership is not isolated by business';
  end if;
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);

  v_replay := public.platform_admin_register_shop(
    '70000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',
    '40000000-0000-4000-8000-000000000004',
    'Manual Test Shop','Manual Owner','manual-owner@example.test',
    '+923001234567','Main Road, Sahiwal',
    'pro',90,'jazzcash',15000,'JC-MAN-0001','Offline registration received via JazzCash'
  );
  if v_replay->>'replayed'<>'true' or v_replay->>'business_id'<>v_business_id::text then
    raise exception 'Manual registration retry did not return the original shop: %',v_replay;
  end if;
  select count(*) into v_payment_count from public.business_subscription_payments
  where business_id=v_business_id;
  if v_payment_count<>1 then raise exception 'Manual registration retry duplicated payment history'; end if;

  begin
    perform public.platform_admin_register_shop(
      '70000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000004',
      'Changed Shop Name','Manual Owner','manual-owner@example.test',
      '+923001234567','Main Road, Sahiwal',
      'pro',90,'jazzcash',15000,'JC-MAN-0001','Offline registration received via JazzCash'
    );
    raise exception 'Manual registration request accepted changed payload';
  exception when others then
    if sqlerrm='Manual registration request accepted changed payload' then raise; end if;
    if position('different details' in sqlerrm)=0 then raise; end if;
  end;

  -- Delimiter characters in user fields must not create an idempotency-hash collision.
  begin
    perform public.platform_admin_register_shop(
      '70000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000004',
      'Manual Test Shop','Manual Owner','manual-owner@example.test',
      '+923001234567','Main Road, Sahiwal',
      'pro',90,'jazzcash',15000,
      'JC-MAN-0001|Offline registration received via JazzCash',null
    );
    raise exception 'Manual registration accepted a delimiter-collision payload';
  exception when others then
    if sqlerrm='Manual registration accepted a delimiter-collision payload' then raise; end if;
    if position('different details' in sqlerrm)=0 then raise; end if;
  end;

  -- Only a trusted platform admin can invoke the server-side registration RPC.
  begin
    perform public.platform_admin_register_shop(
      '70000000-0000-4000-8000-000000000003',
      '40000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000004',
      'Not Allowed','Manual Owner','manual-owner@example.test',
      '+923001234567','Main Road, Sahiwal','basic',30,'cash',1000,
      'CASH-NOT-ALLOWED','Should be denied'
    );
    raise exception 'Non-platform user created a manual shop';
  exception when others then
    if sqlerrm='Non-platform user created a manual shop' then raise; end if;
    if position('Super Admin access required' in sqlerrm)=0 then raise; end if;
  end;

  v_list := public.platform_admin_list_shops('40000000-0000-4000-8000-000000000002');
  if jsonb_array_length(v_list)<>2
     or not exists(select 1 from jsonb_array_elements(v_list) s
       where s->>'business_id'=v_business_id::text and s->>'registration_source'='manual'
         and s->>'owner_email'='manual-owner@example.test'
         and s->>'invitation_pending'='true') then
    raise exception 'Super Admin shop list did not show manual and online shops correctly: %',v_list;
  end if;
  if not exists(select 1 from jsonb_array_elements(v_list) s
      where s->>'registration_source'='online' and s->>'shop_name'='Test Shop') then
    raise exception 'Online self-registration source was not preserved';
  end if;

  -- A shop-side authenticated request cannot forge its registration source or request ID.
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  begin
    update public.businesses set registration_source='manual'
    where name='Test Shop';
    raise exception 'Business owner changed the trusted registration source';
  exception when others then
    if sqlerrm='Business owner changed the trusted registration source' then raise; end if;
    if position('managed by the platform administrator' in sqlerrm)=0 then raise; end if;
  end;
  begin
    insert into public.businesses(name,group_id,registration_source,registration_request_id)
    values (
      'Forged Manual Shop',
      (select id from public.business_groups limit 1),
      'manual',
      '70000000-0000-4000-8000-000000000099'
    );
    raise exception 'Business owner inserted a forged manual shop';
  exception when others then
    if sqlerrm='Business owner inserted a forged manual shop' then raise; end if;
    if position('managed by the platform administrator' in sqlerrm)=0 then
      if position('Manual shop registration is managed by the platform administrator' in sqlerrm)=0 then raise; end if;
    end if;
  end;
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);

  -- Renewal + cash/bank payment are one atomic and idempotent admin action.
  v_action := public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000002',
    '40000000-0000-4000-8000-000000000002',
    v_business_id,'renew','pro',45,2,10000,'easypaisa','EP-MAN-0001','Renewal verified offline'
  );
  if v_action->>'success'<>'true' or v_action->>'replayed'<>'false' then
    raise exception 'Manual subscription renewal failed: %',v_action;
  end if;
  v_replay := public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000002',
    '40000000-0000-4000-8000-000000000002',
    v_business_id,'renew','pro',45,2,10000,'easypaisa','EP-MAN-0001','Renewal verified offline'
  );
  if v_replay->>'replayed'<>'true' then raise exception 'Renewal replay failed: %',v_replay; end if;

  -- A different reference/note boundary previously produced the same
  -- concat_ws('|', ...) string and could be mistaken for an exact retry.
  begin
    perform public.platform_admin_manage_shop_subscription(
      '70000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000002',
      v_business_id,'renew','pro',45,2,10000,'bank',
      'EP-MAN-0001|Renewal','verified offline'
    );
    raise exception 'Changed admin action payload was accepted as an exact retry';
  exception when others then
    if sqlerrm='Changed admin action payload was accepted as an exact retry' then raise; end if;
    if position('already used with different details' in sqlerrm)=0 then raise; end if;
  end;

  select count(*) into v_payment_count from public.business_subscription_payments
  where business_id=v_business_id;
  if v_payment_count<>2 then raise exception 'Renewal replay duplicated the Easypaisa payment'; end if;
  if not exists(select 1 from public.business_subscription_payments
      where business_id=v_business_id and payment_method='easypaisa'
        and payment_reference='EP-MAN-0001' and amount=10000 and status='approved') then
    raise exception 'Easypaisa renewal payment was not recorded as approved';
  end if;

  perform public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000004',
    '40000000-0000-4000-8000-000000000002',
    v_business_id,'suspend',null,null,null,null,null,null,'Owner requested suspension'
  );
  if (select status from public.business_subscriptions where business_id=v_business_id)<>'suspended' then
    raise exception 'Super Admin could not suspend a shop';
  end if;
  perform public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000005',
    '40000000-0000-4000-8000-000000000002',
    v_business_id,'activate',null,null,null,null,null,null,'Reactivated by Super Admin'
  );
  if (select status from public.business_subscriptions where business_id=v_business_id)<>'active' then
    raise exception 'Super Admin could not reactivate a shop with a valid paid period';
  end if;
  perform public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000006',
    '40000000-0000-4000-8000-000000000002',
    v_business_id,'change_plan','basic',null,null,null,null,null,'Plan adjusted'
  );
  if (select plan_code from public.business_subscriptions where business_id=v_business_id)<>'basic' then
    raise exception 'Super Admin could not change a shop plan';
  end if;
  perform public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000007',
    '40000000-0000-4000-8000-000000000002',
    v_business_id,'record_payment','basic',null,null,500,'cash','CASH-MAN-0002','Additional offline payment'
  );
  select count(*) into v_payment_count from public.business_subscription_payments
  where business_id=v_business_id;
  if v_payment_count<>3 then raise exception 'Super Admin offline payment history is incomplete'; end if;
  select count(*) into v_audit_count from public.platform_admin_audit_logs
  where target_business_id=v_business_id;
  if v_audit_count<>6 then raise exception 'Super Admin activity audit log is incomplete: %',v_audit_count; end if;

  -- Legacy shops with no subscription row remain grandfathered, but Super Admin
  -- can suspend them and later restore that original grandfathered state.
  insert into public.business_groups(name) values ('Legacy Group') returning id into v_legacy_business_id;
  insert into public.businesses(name,group_id)
  values ('Grandfathered Legacy Shop',v_legacy_business_id)
  returning id into v_legacy_business_id;
  insert into public.business_group_members(group_id,user_id,role)
  select group_id,'40000000-0000-4000-8000-000000000001','owner'
  from public.businesses where id=v_legacy_business_id;
  insert into public.business_members(business_id,user_id,role)
  values (v_legacy_business_id,'40000000-0000-4000-8000-000000000001','admin');

  v_action := public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000008',
    '40000000-0000-4000-8000-000000000002',
    v_legacy_business_id,'suspend',null,null,null,null,null,null,'Legacy shop paused'
  );
  if v_action->>'status'<>'suspended'
     or not exists(select 1 from public.business_subscriptions
       where business_id=v_legacy_business_id and legacy_grandfathered and status='suspended') then
    raise exception 'Legacy shop could not be suspended safely: %',v_action;
  end if;

  v_action := public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000009',
    '40000000-0000-4000-8000-000000000002',
    v_legacy_business_id,'activate',null,null,null,null,null,null,'Restore legacy access'
  );
  if v_action->>'status'<>'legacy_active'
     or exists(select 1 from public.business_subscriptions where business_id=v_legacy_business_id) then
    raise exception 'Legacy shop activation did not restore grandfathered state: %',v_action;
  end if;
  insert into public.sales(business_id,total) values (v_legacy_business_id,10);

  -- Payment-only recording on a grandfathered shop does not create or activate a subscription.
  v_action := public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000011',
    '40000000-0000-4000-8000-000000000002',
    v_legacy_business_id,'record_payment','basic',null,null,1000,'cash',
    'LEGACY-PAY-ONLY-01','Offline payment recorded without renewal'
  );
  if v_action->>'success'<>'true'
     or exists(select 1 from public.business_subscriptions where business_id=v_legacy_business_id)
     or not exists(select 1 from public.business_subscription_payments
       where business_id=v_legacy_business_id and payment_reference='LEGACY-PAY-ONLY-01'
         and status='approved') then
    raise exception 'Payment-only recording changed legacy entitlement or missed its payment row: %',v_action;
  end if;

  -- A first paid renewal for a grandfathered shop creates its subscription row.
  v_action := public.platform_admin_manage_shop_subscription(
    '70000000-0000-4000-8000-000000000010',
    '40000000-0000-4000-8000-000000000002',
    v_legacy_business_id,'renew','basic',30,1,5000,'cash','LEGACY-RENEW-01','First paid renewal'
  );
  if v_action->>'status'<>'active'
     or not exists(select 1 from public.business_subscriptions
       where business_id=v_legacy_business_id and status='active'
         and plan_code='basic' and not legacy_grandfathered) then
    raise exception 'First paid renewal did not activate a legacy shop: %',v_action;
  end if;
end;
$manual_registration$;

do $subscription$
declare
  v_business_id uuid;
  v_payment_id uuid;
  v_result jsonb;
  v_period_end timestamptz;
  v_device uuid := '50000000-0000-4000-8000-000000000001';
  v_second_device uuid := '50000000-0000-4000-8000-000000000002';
  v_device_session jsonb;
  v_device_token text;
  v_next_device_token text;
  v_staff_token text;
  v_token_hash text;
  v_branch_id uuid;
begin
  select id into v_business_id from public.businesses where name='Test Shop';

  if has_function_privilege('authenticated',
       'public.review_business_subscription_payment(uuid,text,uuid,text,numeric,integer,integer)','EXECUTE') then
    raise exception 'Authenticated role can execute the privileged payment review RPC';
  end if;
  if not has_function_privilege('service_role',
       'public.review_business_subscription_payment(uuid,text,uuid,text,numeric,integer,integer)','EXECUTE') then
    raise exception 'Service role cannot execute the payment review RPC';
  end if;

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  v_result := public.submit_business_subscription_payment(
    v_business_id,'basic',2500,'jazzcash','JC-TEST-001','Synthetic integration test'
  );
  if v_result->>'success'<>'true' or v_result->>'status'<>'pending' then
    raise exception 'Valid payment submission did not remain pending: %',v_result;
  end if;
  v_payment_id := (v_result->>'payment_id')::uuid;

  -- A mismatched independently verified amount must fail without activating the plan.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  begin
    perform public.review_business_subscription_payment(
      v_payment_id,'approved','40000000-0000-4000-8000-000000000002',
      'Mismatch test',2499,30,2
    );
    raise exception 'Mismatched payment amount was approved';
  exception when others then
    if sqlerrm='Mismatched payment amount was approved' then raise; end if;
    if position('does not match' in sqlerrm)=0 then raise; end if;
  end;
  if (select status from public.business_subscription_payments where id=v_payment_id)<>'pending' then
    raise exception 'Failed amount check changed payment status';
  end if;
  if (select status from public.business_subscriptions where business_id=v_business_id)<>'trialing' then
    raise exception 'Failed amount check activated the subscription';
  end if;

  -- Audit persistence is part of the approval transaction: a simulated audit
  -- write failure must roll back both payment status and subscription activation.
  execute $ddl$
    create or replace function public.test_fail_online_payment_audit()
    returns trigger
    language plpgsql
    set search_path = ''
    as $trigger$
    begin
      if new.action='online_payment_approved'
         and pg_catalog.current_setting('test.fail_online_payment_audit',true)='true' then
        raise exception 'synthetic audit insert failure';
      end if;
      return new;
    end;
    $trigger$;
  $ddl$;
  execute 'create trigger test_fail_online_payment_audit before insert on public.platform_admin_audit_logs for each row execute function public.test_fail_online_payment_audit()';
  perform set_config('test.fail_online_payment_audit','true',false);
  begin
    perform public.review_business_subscription_payment(
      v_payment_id,'approved','40000000-0000-4000-8000-000000000002',
      'Verified in synthetic fixture',2500,30,2
    );
    raise exception 'Audit failure did not stop payment approval';
  exception when others then
    if sqlerrm='Audit failure did not stop payment approval' then raise; end if;
    if position('synthetic audit insert failure' in sqlerrm)=0 then raise; end if;
  end;
  perform set_config('test.fail_online_payment_audit','false',false);
  execute 'drop trigger test_fail_online_payment_audit on public.platform_admin_audit_logs';
  execute 'drop function public.test_fail_online_payment_audit()';
  if (select status from public.business_subscription_payments where id=v_payment_id)<>'pending'
     or (select status from public.business_subscriptions where business_id=v_business_id)<>'trialing'
     or exists(select 1 from public.platform_admin_audit_logs where request_id=v_payment_id) then
    raise exception 'Failed audit write did not roll back payment, entitlement and audit together';
  end if;

  v_result := public.review_business_subscription_payment(
    v_payment_id,'approved','40000000-0000-4000-8000-000000000002',
    'Verified in synthetic fixture',2500,30,2
  );
  if v_result->>'status'<>'approved' then raise exception 'Valid payment approval failed: %',v_result; end if;
  if not exists(select 1 from public.platform_admin_audit_logs
      where request_id=v_payment_id and actor_user_id='40000000-0000-4000-8000-000000000002'
        and action='online_payment_approved' and target_business_id=v_business_id
        and details->>'verified_amount'='2500'
        and details->>'payment_id'=v_payment_id::text) then
    raise exception 'Approved payment and verified amount were not atomically audited';
  end if;
  if not exists(select 1 from public.business_subscriptions
      where business_id=v_business_id and plan_code='basic' and status='active' and max_devices=2
        and current_period_starts_at is not null and current_period_ends_at > now()+interval '29 days') then
    raise exception 'Approved payment did not activate the expected dated plan';
  end if;
  select current_period_ends_at into v_period_end
  from public.business_subscriptions where business_id=v_business_id;

  -- An already reviewed payment cannot be approved twice.
  begin
    perform public.review_business_subscription_payment(
      v_payment_id,'approved','40000000-0000-4000-8000-000000000002',
      null,2500,30,2
    );
    raise exception 'Duplicate payment approval unexpectedly succeeded';
  exception when others then
    if sqlerrm='Duplicate payment approval unexpectedly succeeded' then raise; end if;
    if position('Only pending' in sqlerrm)=0 then raise; end if;
  end;
  if (select current_period_ends_at from public.business_subscriptions where business_id=v_business_id)<>v_period_end then
    raise exception 'Duplicate approval extended the subscription twice';
  end if;

  -- A rejected request is recorded but never changes the active subscription.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  v_result := public.submit_business_subscription_payment(
    v_business_id,'pro',5000,'easypaisa','EP-TEST-002','Synthetic rejection test'
  );
  v_payment_id := (v_result->>'payment_id')::uuid;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  v_result := public.review_business_subscription_payment(
    v_payment_id,'rejected','40000000-0000-4000-8000-000000000002',
    'Rejected in synthetic fixture',null,null,null
  );
  if v_result->>'status'<>'rejected' then raise exception 'Payment rejection failed: %',v_result; end if;
  if not exists(select 1 from public.platform_admin_audit_logs
      where request_id=v_payment_id and actor_user_id='40000000-0000-4000-8000-000000000002'
        and action='online_payment_rejected' and target_business_id=v_business_id
        and details->>'decision'='rejected') then
    raise exception 'Rejected payment decision was not atomically audited';
  end if;
  if (select status from public.business_subscription_payments where id=v_payment_id)<>'rejected' then
    raise exception 'Rejected payment status was not persisted';
  end if;
  if (select plan_code from public.business_subscriptions where business_id=v_business_id)<>'basic'
     or (select current_period_ends_at from public.business_subscriptions where business_id=v_business_id)<>v_period_end then
    raise exception 'Rejected payment changed the active plan or its expiry';
  end if;

  -- The approved device allowance permits two installations, then enforces the cap.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  perform public.activate_business_device(v_business_id,v_device,'Test browser 1');
  perform public.activate_business_device(v_business_id,v_second_device,'Test browser 2');
  begin
    perform public.activate_business_device(v_business_id,'50000000-0000-4000-8000-000000000003','Test browser 3');
    raise exception 'Device activation exceeded the configured limit';
  exception when others then
    if sqlerrm='Device activation exceeded the configured limit' then raise; end if;
    if position('Device limit reached' in sqlerrm)=0 then raise; end if;
  end;

  update public.business_subscriptions
  set current_period_ends_at=now()-interval '1 second'
  where business_id=v_business_id;
  begin
    perform public.activate_business_device(v_business_id,'50000000-0000-4000-8000-000000000004','After expiry');
    raise exception 'Expired paid subscription activated a new device';
  exception when others then
    if sqlerrm='Expired paid subscription activated a new device' then raise; end if;
    if position('Paid subscription expired' in sqlerrm)=0 then raise; end if;
  end;

  -- Existing active devices can be deactivated after expiry to free a slot.
  perform public.deactivate_business_device(v_business_id,v_device);
  if exists(select 1 from public.business_device_activations
      where business_id=v_business_id and device_id=v_device and is_active) then
    raise exception 'Expired subscription prevented device deactivation';
  end if;

  -- An expired subscription must also block reactivation of a previously licensed device.
  begin
    perform public.activate_business_device(v_business_id,v_device,'Previously licensed browser');
    raise exception 'Expired subscription reactivated a previously licensed device';
  exception when others then
    if sqlerrm='Expired subscription reactivated a previously licensed device' then raise; end if;
    if position('Paid subscription expired' in sqlerrm)=0 then raise; end if;
  end;

  -- Repeated deactivation is safe and does not reactivate or duplicate a slot.
  v_result := public.deactivate_business_device(v_business_id,v_device);
  if v_result->>'success'<>'true' or v_result->>'deactivated'<>'false' then
    raise exception 'Repeated device deactivation was not idempotent: %',v_result;
  end if;

  -- Expired owners can submit and receive approval for renewal; the new period starts now,
  -- not at the old expired end date.
  -- Database triggers reject writes even when an already-open client calls a SECURITY DEFINER RPC.
  begin
    perform public.test_commit_sale(v_business_id);
    raise exception 'Expired subscription allowed a SECURITY DEFINER business write';
  exception when others then
    if sqlerrm='Expired subscription allowed a SECURITY DEFINER business write' then raise; end if;
    if position('Business subscription is not active' in sqlerrm)=0 then raise; end if;
  end;

  begin
    insert into public.sales(business_id,total) values (v_business_id,456);
    raise exception 'Expired subscription allowed a direct business write';
  exception when others then
    if sqlerrm='Expired subscription allowed a direct business write' then raise; end if;
    if position('Business subscription is not active' in sqlerrm)=0 then raise; end if;
  end;

  begin
    update public.business_settings
    set invoice_footer='Should be blocked after expiry'
    where business_id=v_business_id;
    raise exception 'Expired subscription allowed business settings update';
  exception when others then
    if sqlerrm='Expired subscription allowed business settings update' then raise; end if;
    if position('Business subscription is not active' in sqlerrm)=0 then raise; end if;
  end;

  begin
    update public.businesses set name='Should be blocked after expiry'
    where id=v_business_id;
    raise exception 'Expired subscription allowed business profile update';
  exception when others then
    if sqlerrm='Expired subscription allowed business profile update' then raise; end if;
    if position('Business subscription is not active' in sqlerrm)=0 then raise; end if;
  end;

  -- Subscription payment requests remain available so the owner can renew.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  v_result := public.submit_business_subscription_payment(
    v_business_id,'pro',5000,'bank','BANK-EXPIRED-003','Renew after expiry'
  );
  if v_result->>'status'<>'pending' then
    raise exception 'Expired subscription prevented renewal payment request';
  end if;
  v_payment_id := (v_result->>'payment_id')::uuid;

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  v_result := public.review_business_subscription_payment(
    v_payment_id,'approved','40000000-0000-4000-8000-000000000002',
    'Renewal after expiry',5000,30,2
  );
  if v_result->>'status'<>'approved'
     or (v_result->>'period_starts_at')::timestamptz < now()-interval '1 minute'
     or (v_result->>'period_ends_at')::timestamptz <= now()+interval '29 days' then
    raise exception 'Expired subscription renewal did not start a fresh paid period: %',v_result;
  end if;

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  perform public.activate_business_device(v_business_id,v_device,'Reactivated after renewal');
  if not exists(select 1 from public.business_device_activations
      where business_id=v_business_id and device_id=v_device and is_active) then
    raise exception 'Renewed subscription did not allow an existing device slot to reactivate';
  end if;

  -- An active installation receives an opaque, short-lived server-issued session token.
  v_device_session := public.create_business_device_session(v_business_id,v_device);
  v_device_token := v_device_session->>'session_token';
  if v_device_session->>'success'<>'true'
     or v_device_token is null
     or length(v_device_token)<>64
     or (v_device_session->>'expires_at')::timestamptz <= now() then
    raise exception 'Active device did not receive a valid short-lived session: %',v_device_session;
  end if;

  perform set_config('request.headers',
    jsonb_build_object('x-client-info','AlSyedBusinessSuite;device-session='||v_device_token)::text,false);
  if public.validate_business_device_session(v_business_id) is not true then
    raise exception 'Valid device session failed the Edge Function validation helper';
  end if;
  select id into v_branch_id from public.branches
  where business_id=v_business_id and is_default=true and is_active=true
  limit 1;
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  v_result := public.assign_branch_staff_membership_with_device_session(
    v_business_id,v_branch_id,'40000000-0000-4000-8000-000000000003',
    'staff','{"view":true}'::jsonb,'40000000-0000-4000-8000-000000000001'
  );
  if v_result->>'success'<>'true' then
    raise exception 'Valid owner device session did not authorize staff provisioning: %',v_result;
  end if;
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  insert into public.sales(business_id,total) values(v_business_id,901);

  -- Branch stock-transfer records are explicitly protected by the same device guard.
  perform set_config('request.headers','{}',false);
  begin
    insert into public.stock_transfers(business_id) values(v_business_id);
    raise exception 'Stock transfer record was written without a device session';
  exception when others then
    if sqlerrm='Stock transfer record was written without a device session' then raise; end if;
    if position('Active device session required' in sqlerrm)=0 then raise; end if;
  end;
  perform set_config('request.headers',
    jsonb_build_object('x-client-info','AlSyedBusinessSuite;device-session='||v_device_token)::text,false);
  insert into public.stock_transfers(business_id) values(v_business_id);

  -- Anonymous requests cannot use the trusted SQL/auth-trigger compatibility path.
  perform set_config('request.jwt.claim.sub','',false);
  perform set_config('request.jwt.claims','{"role":"anon"}',false);
  perform set_config('request.path','/rest/v1/sales',false);
  begin
    insert into public.sales(business_id,total) values(v_business_id,909);
    raise exception 'Anonymous business write unexpectedly succeeded';
  exception when others then
    if sqlerrm='Anonymous business write unexpectedly succeeded' then raise; end if;
    if position('Authentication required' in sqlerrm)=0 then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  perform set_config('request.path','',false);

  -- Direct REST writes without the session token are rejected.
  perform set_config('request.headers','{}',false);
  if public.validate_business_device_session(v_business_id) is not false then
    raise exception 'Missing device token passed the Edge Function validation helper';
  end if;
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  begin
    perform public.assign_branch_staff_membership_with_device_session(
      v_business_id,v_branch_id,'40000000-0000-4000-8000-000000000003',
      'staff','{"view":true}'::jsonb,'40000000-0000-4000-8000-000000000001'
    );
    raise exception 'Staff provisioning succeeded without a device session';
  exception when others then
    if sqlerrm='Staff provisioning succeeded without a device session' then raise; end if;
    if position('Active device session required' in sqlerrm)=0 then raise; end if;
  end;
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  begin
    insert into public.sales(business_id,total) values(v_business_id,902);
    raise exception 'Business write succeeded without a device session';
  exception when others then
    if sqlerrm='Business write succeeded without a device session' then raise; end if;
    if position('Active device session required' in sqlerrm)=0 then raise; end if;
  end;

  -- A guessed or mismatched token is rejected.
  perform set_config('request.headers',
    jsonb_build_object('x-client-info','AlSyedBusinessSuite;device-session='||repeat('a',64))::text,false);
  begin
    insert into public.sales(business_id,total) values(v_business_id,903);
    raise exception 'Business write succeeded with an invalid device session';
  exception when others then
    if sqlerrm='Business write succeeded with an invalid device session' then raise; end if;
    if position('Device session is invalid' in sqlerrm)=0 then raise; end if;
  end;

  -- Device deactivation revokes all previously issued tokens immediately.
  perform set_config('request.headers',
    jsonb_build_object('x-client-info','AlSyedBusinessSuite;device-session='||v_device_token)::text,false);
  perform public.deactivate_business_device(v_business_id,v_device);
  if public.validate_business_device_session(v_business_id) is not false then
    raise exception 'Deactivated device passed the Edge Function validation helper';
  end if;
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  begin
    perform public.assign_branch_staff_membership_with_device_session(
      v_business_id,v_branch_id,'40000000-0000-4000-8000-000000000003',
      'staff','{"view":true}'::jsonb,'40000000-0000-4000-8000-000000000001'
    );
    raise exception 'Revoked device session allowed staff provisioning';
  exception when others then
    if sqlerrm='Revoked device session allowed staff provisioning' then raise; end if;
    if position('Device session is invalid' in sqlerrm)=0 then raise; end if;
  end;
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  begin
    perform public.test_commit_sale(v_business_id);
    raise exception 'Revoked device session allowed a SECURITY DEFINER business write';
  exception when others then
    if sqlerrm='Revoked device session allowed a SECURITY DEFINER business write' then raise; end if;
    if position('Device session is invalid' in sqlerrm)=0 then raise; end if;
  end;

  -- Reactivation creates a new session; the old token remains revoked.
  perform public.activate_business_device(v_business_id,v_device,'Reactivated device');
  v_device_session := public.create_business_device_session(v_business_id,v_device);
  v_next_device_token := v_device_session->>'session_token';
  if v_next_device_token is null or v_next_device_token=v_device_token then
    raise exception 'Reactivated device did not receive a fresh session token';
  end if;
  perform set_config('request.headers',
    jsonb_build_object('x-client-info','AlSyedBusinessSuite;device-session='||v_next_device_token)::text,false);
  if public.validate_business_device_session(v_business_id) is not true then
    raise exception 'Fresh device token failed the Edge Function validation helper';
  end if;

  perform set_config('request.headers',
    jsonb_build_object('x-client-info','AlSyedBusinessSuite;device-session='||v_device_token)::text,false);
  begin
    insert into public.sales(business_id,total) values(v_business_id,904);
    raise exception 'Old device token worked after reactivation';
  exception when others then
    if sqlerrm='Old device token worked after reactivation' then raise; end if;
    if position('Device session is invalid' in sqlerrm)=0 then raise; end if;
  end;

  perform set_config('request.headers',
    jsonb_build_object('x-client-info','AlSyedBusinessSuite;device-session='||v_next_device_token)::text,false);
  insert into public.sales(business_id,total) values(v_business_id,905);

  -- Staff membership setup is itself protected and therefore uses the owner's valid session.
  insert into public.business_members(business_id,user_id,role)
  values(v_business_id,'40000000-0000-4000-8000-000000000003','staff');

  -- Expired tokens are denied even while the underlying installation remains active.
  v_token_hash := encode(sha256(convert_to(v_next_device_token,'UTF8')),'hex');
  update public.business_device_sessions
  set created_at=now()-interval '1 day',
      expires_at=now()-interval '1 second'
  where token_hash=v_token_hash;
  if public.validate_business_device_session(v_business_id) is not false then
    raise exception 'Expired token passed the Edge Function validation helper';
  end if;
  begin
    insert into public.sales(business_id,total) values(v_business_id,906);
    raise exception 'Expired device session allowed a business write';
  exception when others then
    if sqlerrm='Expired device session allowed a business write' then raise; end if;
    if position('Device session is invalid' in sqlerrm)=0 then raise; end if;
  end;

  -- Staff may create a session only for an installation that is already licensed.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000003',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  v_device_session := public.create_business_device_session(v_business_id,v_device);
  v_staff_token := v_device_session->>'session_token';
  perform set_config('request.headers',
    jsonb_build_object('x-client-info','AlSyedBusinessSuite;device-session='||v_staff_token)::text,false);
  if public.validate_business_device_session(v_business_id) is not true then
    raise exception 'Staff device session failed the Edge Function validation helper';
  end if;
  insert into public.sales(business_id,total) values(v_business_id,907);

  -- Signing out revokes every token issued to this user on the current installation.
  v_result := public.revoke_business_device_session(v_business_id);
  if v_result->>'success'<>'true' or v_result->>'revoked'<>'true'
     or public.validate_business_device_session(v_business_id) is not false then
    raise exception 'Sign-out did not revoke the current device session: %',v_result;
  end if;
  begin
    insert into public.sales(business_id,total) values(v_business_id,910);
    raise exception 'Signed-out device session allowed a business write';
  exception when others then
    if sqlerrm='Signed-out device session allowed a business write' then raise; end if;
    if position('Device session is invalid' in sqlerrm)=0 then raise; end if;
  end;

  -- Trusted service-role jobs remain able to write without a browser device token.
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  perform set_config('request.headers','{}',false);
  insert into public.sales(business_id,total) values(v_business_id,908);

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  perform set_config('request.headers','{}',false);

  -- An expired trial must block activation just like an expired paid period.
  update public.business_subscriptions
  set status='trialing',
      trial_started_at=now()-interval '14 days',
      trial_ends_at=now()-interval '1 second'
  where business_id=v_business_id;
  begin
    perform public.activate_business_device(v_business_id,'50000000-0000-4000-8000-000000000005','Expired trial device');
    raise exception 'Expired trial activated a new device';
  exception when others then
    if sqlerrm='Expired trial activated a new device' then raise; end if;
    if position('Free trial expired' in sqlerrm)=0 then raise; end if;
  end;

  -- Businesses without a subscription row are grandfathered and remain writable.
  insert into public.business_groups(id,name)
  values ('60000000-0000-4000-8000-000000000001','Legacy Group');
  insert into public.businesses(id,name,group_id)
  values ('60000000-0000-4000-8000-000000000001','Legacy Shop','60000000-0000-4000-8000-000000000001');
  insert into public.business_members(business_id,user_id,role)
  values ('60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','admin');
  insert into public.sales(business_id,total)
  values ('60000000-0000-4000-8000-000000000001',789);
  if not exists(select 1 from public.sales
      where business_id='60000000-0000-4000-8000-000000000001' and total=789) then
    raise exception 'Legacy business without a subscription row was unexpectedly blocked';
  end if;
end;
$subscription$;

select 'Owner onboarding, subscription payment review and device licensing PostgreSQL checks passed' as result;
