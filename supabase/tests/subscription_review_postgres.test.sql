-- Run after the subscription fixture and migrations 045–048.
-- All rows and users are synthetic and confined to disposable PostgreSQL.

insert into auth.users(id,raw_user_meta_data,raw_app_meta_data)
values
 ('40000000-0000-4000-8000-000000000001',
  '{"onboarding_type":"business_owner","full_name":"Test Owner","business_name":"Test Shop","group_name":"Al Syed Group"}'::jsonb,
  '{}'::jsonb),
 ('40000000-0000-4000-8000-000000000002',
  '{"full_name":"Test Platform Reviewer"}'::jsonb,
  '{"platform_admin":true}'::jsonb);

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
end;
$subscription$;

select 'Owner onboarding, subscription payment review and device licensing PostgreSQL checks passed' as result;
