-- Run after the subscription fixture and migrations 045–048.
-- All rows and users are synthetic and confined to disposable PostgreSQL.

insert into auth.users(id,raw_user_meta_data,raw_app_meta_data)
values
 ('40000000-0000-4000-8000-000000000001',
  '{"onboarding_type":"business_owner","full_name":"Test Owner","business_name":"Test Shop","group_name":"Al Syed Group"}'::jsonb,
  '{}'::jsonb),
 ('40000000-0000-4000-8000-000000000002',
  '{"full_name":"Test Platform Reviewer"}'::jsonb,
  '{"platform_admin":true}'::jsonb),
 ('40000000-0000-4000-8000-000000000003',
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
