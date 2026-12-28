-- Run after the disposable fixture and subscription migrations 202612270001–006.
-- All rows and users are synthetic and confined to disposable PostgreSQL.

insert into auth.users(id,raw_user_meta_data,raw_app_meta_data,email_confirmed_at)
values
 ('40000000-0000-4000-8000-000000000001',
  '{"onboarding_type":"business_owner","full_name":"Test Owner","business_name":"Test Shop","group_name":"Al Syed Group"}'::jsonb,
  '{}'::jsonb, null),
 ('40000000-0000-4000-8000-000000000002',
  '{"full_name":"Test Platform Reviewer"}'::jsonb,
  '{"platform_admin":true}'::jsonb, now());

do $unconfirmed$
begin
  if exists(select 1 from public.business_groups) then
    raise exception 'Unconfirmed owner signup must not create a workspace';
  end if;
end;
$unconfirmed$;
update auth.users set email_confirmed_at=now()
where id='40000000-0000-4000-8000-000000000001';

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

-- A malformed trial with no expiry timestamp must fail closed at the database boundary.
do $null_trial_expiry$
declare
  v_business_id uuid;
begin
  select id into v_business_id from public.businesses where name='Test Shop';
  -- Simulate a legacy/corrupt row by temporarily bypassing the schema check in this disposable DB only.
  alter table public.business_subscriptions
    drop constraint business_subscriptions_trial_dates_check;
  update public.business_subscriptions
  set trial_ends_at = null
  where business_id = v_business_id;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  begin
    perform public.activate_business_device(
      v_business_id,'50000000-0000-4000-8000-000000000099','Null-expiry trial'
    );
    raise exception 'Trial with a missing expiry date activated a device';
  exception when others then
    if sqlerrm='Trial with a missing expiry date activated a device' then raise; end if;
    if position('Free trial expired' in sqlerrm)=0 then raise; end if;
  end;
  update public.business_subscriptions
  set trial_ends_at = now() + interval '14 days'
  where business_id = v_business_id;
  alter table public.business_subscriptions
    add constraint business_subscriptions_trial_dates_check
    check (trial_ends_at > trial_started_at);
end;
$null_trial_expiry$;

do $subscription$
declare
  v_business_id uuid;
  v_payment_id uuid;
  v_result jsonb;
  v_period_end timestamptz;
  v_device uuid := '50000000-0000-4000-8000-000000000001';
  v_second_device uuid := '50000000-0000-4000-8000-000000000002';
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

  v_result := public.review_business_subscription_payment(
    v_payment_id,'approved','40000000-0000-4000-8000-000000000002',
    'Verified in synthetic fixture',2500,30,2
  );
  if v_result->>'status'<>'approved' then raise exception 'Valid payment approval failed: %',v_result; end if;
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

  -- Subscription payment requests remain available so the owner can renew.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  v_result := public.submit_business_subscription_payment(
    v_business_id,'pro',5000,'bank','BANK-EXPIRED-003','Renew after expiry'
  );
  if v_result->>'status'<>'pending' then
    raise exception 'Expired subscription prevented renewal payment request';
  end if;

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

do $additional_shop$
declare
  v_group_id uuid;
  v_shop_id uuid;
  v_request_id uuid := '70000000-0000-4000-8000-000000000001';
  v_result jsonb;
  v_payment_id uuid;
begin
  select group_id into v_group_id from public.businesses where name='Test Shop';
  if v_group_id is null then raise exception 'Existing owner group not found for additional shop test'; end if;
  if has_function_privilege('authenticated','public.create_business(text)','execute') then
    raise exception 'Authenticated clients can still use the legacy unmetered business creation RPC';
  end if;
  if has_function_privilege('anon','public.create_business(text)','execute') then
    raise exception 'Anonymous clients can use the legacy unmetered business creation RPC';
  end if;
  if has_table_privilege('authenticated','public.businesses','insert') then
    raise exception 'Authenticated clients can bypass licensed onboarding with direct business inserts';
  end if;
  if has_table_privilege('authenticated','public.business_members','insert') then
    raise exception 'Authenticated clients can directly self-assign business memberships';
  end if;
  if has_table_privilege('authenticated','public.business_groups','insert') then
    raise exception 'Authenticated clients can bypass owner onboarding with direct group inserts';
  end if;
  if has_table_privilege('authenticated','public.business_creation_requests','select') then
    raise exception 'Authenticated clients can read private shop creation request keys';
  end if;
  if has_function_privilege('anon','public.create_additional_business(uuid,text,text,uuid)','execute') then
    raise exception 'Anonymous clients can execute additional shop creation';
  end if;
  if not has_function_privilege('authenticated','public.create_additional_business(uuid,text,text,uuid)','execute') then
    raise exception 'Authenticated group owners cannot execute additional shop creation';
  end if;

  insert into auth.users(id,raw_user_meta_data,raw_app_meta_data,email_confirmed_at)
  values ('40000000-0000-4000-8000-000000000003','{"full_name":"Test Group Admin"}'::jsonb,'{}'::jsonb,now());
  insert into public.business_group_members(group_id,user_id,role)
  values (v_group_id,'40000000-0000-4000-8000-000000000003','manager');

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  v_result := public.create_additional_business(v_group_id,'Second Shop','pro',v_request_id);
  v_shop_id := (v_result->>'business_id')::uuid;
  if v_shop_id is null or v_result->>'status'<>'pending' or v_result->>'plan_code'<>'pro' then
    raise exception 'Additional paid shop was not created in pending state: %',v_result;
  end if;
  if not exists(select 1 from public.business_subscriptions
      where business_id=v_shop_id and status='pending' and plan_code='pro'
        and trial_started_at is null and trial_ends_at is null and max_devices=1) then
    raise exception 'Additional shop received a trial or incorrect initial license';
  end if;
  if not exists(select 1 from public.business_members
      where business_id=v_shop_id and user_id='40000000-0000-4000-8000-000000000001' and role='admin') then
    raise exception 'Group owner was not made additional-shop admin';
  end if;
  if exists(select 1 from public.business_members
      where business_id=v_shop_id and user_id='40000000-0000-4000-8000-000000000003') then
    raise exception 'Group manager unexpectedly received additional-shop access';
  end if;
  if not exists(select 1 from public.branches
      where business_id=v_shop_id and code='MAIN' and is_default and is_active) then
    raise exception 'Additional shop default branch missing';
  end if;
  if not exists(select 1 from public.business_settings
      where business_id=v_shop_id and currency='PKR' and date_format='DD/MM/YYYY') then
    raise exception 'Additional shop PKR settings missing';
  end if;

  -- Same idempotency key must return the same shop even if a client retries with changed fields.
  v_result := public.create_additional_business(v_group_id,'A Different Name','basic',v_request_id);
  if (v_result->>'business_id')::uuid <> v_shop_id
     or v_result->>'reused'<>'true'
     or v_result->>'business_name'<>'Second Shop'
     or v_result->>'plan_code'<>'pro' then
    raise exception 'Additional shop retry changed or duplicated the original shop: %',v_result;
  end if;
  if (select count(*) from public.businesses where group_id=v_group_id and name='Second Shop')<>1 then
    raise exception 'Idempotent shop retry created a duplicate';
  end if;

  -- A group manager cannot create another shop; only the group owner may purchase a license.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000003',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  begin
    perform public.create_additional_business(
      v_group_id,'Unauthorized Shop','basic','70000000-0000-4000-8000-000000000002'
    );
    raise exception 'Group manager unexpectedly created an additional shop';
  exception when others then
    if sqlerrm='Non-member unexpectedly created an additional shop' then raise; end if;
    if position('business group owner' in sqlerrm)=0 then raise; end if;
  end;

  -- Pending additional shops cannot activate a device or write operational data.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  begin
    perform public.activate_business_device(v_shop_id,'70000000-0000-4000-8000-000000000003','Pending shop device');
    raise exception 'Pending additional shop activated a device';
  exception when others then
    if sqlerrm='Pending additional shop activated a device' then raise; end if;
    if position('Business subscription is not active' in sqlerrm)=0 then raise; end if;
  end;

  v_result := public.submit_business_subscription_payment(
    v_shop_id,'pro',5000,'jazzcash','JC-SECOND-SHOP-001','Additional paid shop activation'
  );
  v_payment_id := (v_result->>'payment_id')::uuid;
  if v_result->>'status'<>'pending' then raise exception 'Additional shop payment was not pending'; end if;

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  v_result := public.review_business_subscription_payment(
    v_payment_id,'approved','40000000-0000-4000-8000-000000000002',
    'Verified additional shop payment',5000,30,1
  );
  if v_result->>'status'<>'approved' then raise exception 'Additional shop payment approval failed: %',v_result; end if;
  if not exists(select 1 from public.business_subscriptions
      where business_id=v_shop_id and status='active' and plan_code='pro'
        and trial_started_at is null and trial_ends_at is null
        and current_period_ends_at > now()+interval '29 days') then
    raise exception 'Additional shop paid license was not activated correctly';
  end if;

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);
  perform public.activate_business_device(v_shop_id,'70000000-0000-4000-8000-000000000003','Paid additional shop device');
  if not exists(select 1 from public.business_device_activations
      where business_id=v_shop_id and device_id='70000000-0000-4000-8000-000000000003' and is_active) then
    raise exception 'Paid additional shop did not activate its licensed device';
  end if;
end;
$additional_shop$;

select 'Owner onboarding, additional paid shops, subscription review and device licensing PostgreSQL checks passed' as result;


do $platform_manual_shop$
declare
  v_owner uuid := '80000000-0000-4000-8000-000000000001';
  v_operator uuid := '80000000-0000-4000-8000-000000000002';
  v_business uuid;
  v_result jsonb;
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data,email_confirmed_at)
  values
    (v_owner,'cash-customer@example.test','{"full_name":"Cash Customer","onboarding_type":"platform_manual_shop_owner"}'::jsonb,'{}'::jsonb,now()),
    (v_operator,'platform-admin@example.test','{}'::jsonb,'{"platform_admin":true}'::jsonb,now());

  if has_function_privilege('authenticated',
       'public.provision_platform_manual_shop(uuid,text,text,text,text,text,integer,integer,uuid)','EXECUTE') then
    raise exception 'Authenticated role can provision platform manual shops';
  end if;
  if not has_function_privilege('service_role',
       'public.provision_platform_manual_shop(uuid,text,text,text,text,text,integer,integer,uuid)','EXECUTE') then
    raise exception 'Service role cannot provision platform manual shops';
  end if;

  perform set_config('request.jwt.claim.sub',v_operator::text,false);
  perform set_config('request.jwt.claims','{"role":"service_role"}',false);
  v_result := public.provision_platform_manual_shop(
    v_owner,'cash-customer@example.test','Cash Customer','Cash Customer Group',
    'Cash Customer Shop','pro',45,3,v_operator
  );
  v_business := (v_result->>'business_id')::uuid;
  if v_result->>'status'<>'active' or v_business is null then
    raise exception 'Cash shop was not provisioned as active: %',v_result;
  end if;
  if not exists(select 1 from public.business_subscriptions
      where business_id=v_business and status='active' and plan_code='pro'
        and max_devices=3 and current_period_ends_at > now()+interval '44 days') then
    raise exception 'Manual shop license duration or device cap is incorrect';
  end if;
  if not exists(select 1 from public.business_group_members
      where user_id=v_owner and role='owner') or not exists(
      select 1 from public.business_members where business_id=v_business and user_id=v_owner and role='admin') then
    raise exception 'Invited customer was not provisioned as group and shop owner';
  end if;
  if not exists(select 1 from public.platform_manual_shop_registry
      where business_id=v_business and owner_email='cash-customer@example.test' and created_by=v_operator) then
    raise exception 'Private cash-sale registry row is missing';
  end if;
  if has_table_privilege('authenticated','public.platform_manual_shop_registry','select') then
    raise exception 'Authenticated users can read private manual shop registry';
  end if;
  if has_function_privilege('authenticated',
       'public.set_platform_manual_shop_license(uuid,text,integer,integer,uuid)','EXECUTE') then
    raise exception 'Authenticated role can change platform manual shop licenses';
  end if;
  if not has_function_privilege('service_role',
       'public.set_platform_manual_shop_license(uuid,text,integer,integer,uuid)','EXECUTE') then
    raise exception 'Service role cannot change platform manual shop licenses';
  end if;

  -- A service-role request is not sufficient by itself: the supplied operator
  -- must still be an immutable platform administrator for both RPCs.
  begin
    perform public.provision_platform_manual_shop(
      v_owner,'cash-customer@example.test','Cash Customer','Unauthorized Group',
      'Unauthorized Shop','basic',30,1,v_owner
    );
    raise exception 'Non-admin operator unexpectedly provisioned a manual shop';
  exception when others then
    if sqlerrm='Non-admin operator unexpectedly provisioned a manual shop' then raise; end if;
    if position('Trusted platform administrator required' in sqlerrm)=0 then raise; end if;
  end;
  begin
    perform public.set_platform_manual_shop_license(v_business,'suspended',null,null,v_owner);
    raise exception 'Non-admin operator unexpectedly changed a manual shop license';
  exception when others then
    if sqlerrm='Non-admin operator unexpectedly changed a manual shop license' then raise; end if;
    if position('Trusted platform administrator required' in sqlerrm)=0 then raise; end if;
  end;

  v_result := public.set_platform_manual_shop_license(v_business,'suspended',null,null,v_operator);
  if v_result->>'status'<>'suspended' or
     (select status from public.business_subscriptions where business_id=v_business)<>'suspended' then
    raise exception 'Manual shop deactivation did not suspend its license';
  end if;
  v_result := public.set_platform_manual_shop_license(v_business,'active',90,5,v_operator);
  if v_result->>'status'<>'active' or not exists(
      select 1 from public.business_subscriptions
      where business_id=v_business and status='active' and max_devices=5
        and current_period_ends_at > now()+interval '89 days') then
    raise exception 'Manual shop reactivation did not apply new duration and device limit';
  end if;

  perform set_config('request.jwt.claim.sub',v_owner::text,false);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',false);

  -- Reusing the same JazzCash receipt for another shop is rejected globally,
  -- even if the casing and surrounding whitespace differ.
  begin
    perform public.submit_business_subscription_payment(
      v_business,'pro',2500,'jazzcash',' jc-test-001 ','Cross-shop duplicate receipt test'
    );
    raise exception 'The same payment receipt was accepted for a second shop';
  exception when others then
    if sqlerrm='The same payment receipt was accepted for a second shop' then raise; end if;
    if position('already been submitted on the platform' in sqlerrm)=0 then raise; end if;
  end;

  -- The same platform-wide protection applies to Easypaisa and bank references.
  begin
    perform public.submit_business_subscription_payment(
      v_business,'pro',5000,'easypaisa',' ep-test-002 ','Cross-shop Easypaisa duplicate test'
    );
    raise exception 'The same Easypaisa receipt was accepted for a second shop';
  exception when others then
    if sqlerrm='The same Easypaisa receipt was accepted for a second shop' then raise; end if;
    if position('already been submitted on the platform' in sqlerrm)=0 then raise; end if;
  end;

  begin
    perform public.submit_business_subscription_payment(
      v_business,'basic',5000,'bank',' bank-expired-003 ','Cross-shop bank duplicate test'
    );
    raise exception 'The same bank receipt was accepted for a second shop';
  exception when others then
    if sqlerrm='The same bank receipt was accepted for a second shop' then raise; end if;
    if position('already been submitted on the platform' in sqlerrm)=0 then raise; end if;
  end;

  -- Identical text under a different payment method is a separate namespace.
  v_result := public.submit_business_subscription_payment(
    v_business,'basic',2500,'bank','JC-TEST-001','Different method namespace test'
  );
  if v_result->>'status'<>'pending' then
    raise exception 'Same reference text under a different payment method was unexpectedly blocked';
  end if;

  begin
    perform public.provision_platform_manual_shop(
      v_owner,'cash-customer@example.test','Cash Customer','Another Group',
      'Unauthorized Shop','basic',30,1,v_operator
    );
    raise exception 'Authenticated owner unexpectedly used platform provisioning';
  exception when others then
    if sqlerrm='Authenticated owner unexpectedly used platform provisioning' then raise; end if;
    if position('Trusted server role required' in sqlerrm)=0 then raise; end if;
  end;
end;
$platform_manual_shop$;
