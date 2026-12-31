-- Verify audited manual payment approval, safe extension, and RLS on disposable PostgreSQL.
begin;

insert into auth.users(id, raw_user_meta_data, email_confirmed_at)
values ('40000000-0000-4000-8000-000000000001', '{}', now());
insert into public.business_groups(id,name)
values ('40000000-0000-4000-8000-000000000001','Payment Test Group');
insert into public.businesses(id,name,group_id)
values ('40000000-0000-4000-8000-000000000001','Payment Test Shop','40000000-0000-4000-8000-000000000001');
insert into public.business_group_members(group_id,user_id,role)
values ('40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','owner');
insert into public.business_members(business_id,user_id,role)
values ('40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','admin');
insert into public.business_subscriptions(business_id,plan_code,status,trial_started_at,trial_ends_at,max_devices)
values ('40000000-0000-4000-8000-000000000001','trial','trialing',now(),now()+interval '14 days',1);
insert into public.businesses(id,name,group_id)
values ('40000000-0000-4000-8000-000000000002','Legacy Payment Test Shop','40000000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role)
values ('40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','admin');
insert into public.businesses(id,name,group_id)
values ('40000000-0000-4000-8000-000000000003','Suspended Payment Test Shop','40000000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role)
values ('40000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001','admin');
insert into public.business_subscriptions(
 business_id,plan_code,status,trial_started_at,trial_ends_at,max_devices,
 current_period_starts_at,current_period_ends_at
) values (
 '40000000-0000-4000-8000-000000000003','pro','suspended',
 now()-interval '40 days',now()-interval '26 days',1,
 now()-interval '20 days',now()+interval '10 days'
);

set local role service_role;
do $$
declare
  v_payment_id uuid;
  v_replay_id uuid;
  v_first_end timestamptz;
  v_second_start timestamptz;
  v_second_end timestamptz;
  v_legacy_payment_id uuid;
begin
  v_payment_id := public.approve_platform_subscription_payment(
    '50000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000001','basic',2500,'cash',null,30,
    '40000000-0000-4000-8000-000000000001'
  );
  if v_payment_id is null then raise exception 'First approved payment did not return an ID'; end if;
  v_replay_id := public.approve_platform_subscription_payment(
    '50000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000001','basic',2500,'cash',null,30,
    '40000000-0000-4000-8000-000000000001'
  );
  if v_replay_id is distinct from v_payment_id then raise exception 'Idempotent replay did not return original payment'; end if;
  select current_period_ends_at into v_first_end from public.business_subscriptions
  where business_id='40000000-0000-4000-8000-000000000001';
  if not exists(select 1 from public.business_subscriptions where business_id='40000000-0000-4000-8000-000000000001' and status='active' and plan_code='basic') then
    raise exception 'First approved payment did not activate the subscription';
  end if;

  perform public.approve_platform_subscription_payment(
    '50000000-0000-4000-8000-000000000002',
    '40000000-0000-4000-8000-000000000001','pro',5000,'jazzcash','JZ-TEST-002',30,
    '40000000-0000-4000-8000-000000000001'
  );
  select current_period_starts_at,current_period_ends_at into v_second_start,v_second_end
  from public.business_subscriptions where business_id='40000000-0000-4000-8000-000000000001';
  if v_second_start is distinct from v_first_end then raise exception 'Renewal must extend from the current paid expiry'; end if;
  if v_second_end < v_first_end + interval '29 days 23 hours' then raise exception 'Renewal duration was not applied'; end if;
  if (select count(*) from public.business_subscription_payments where business_id='40000000-0000-4000-8000-000000000001')<>2 then
    raise exception 'Payment audit rows are missing';
  end if;

  v_legacy_payment_id := public.approve_platform_subscription_payment(
    '50000000-0000-4000-8000-000000000005',
    '40000000-0000-4000-8000-000000000002','basic',1200,'cash',null,15,
    '40000000-0000-4000-8000-000000000001'
  );
  if v_legacy_payment_id is null or not exists (
    select 1 from public.business_subscriptions
    where business_id='40000000-0000-4000-8000-000000000002'
      and status='active' and current_period_ends_at > pg_catalog.now()
      and trial_ends_at <= pg_catalog.now()
  ) then
    raise exception 'Legacy shop without a subscription row was not safely activated';
  end if;

  -- A new payment must preserve remaining paid time but never clear a platform suspension.
  perform public.approve_platform_subscription_payment(
    '50000000-0000-4000-8000-000000000011',
    '40000000-0000-4000-8000-000000000003','pro',3000,'cash',null,30,
    '40000000-0000-4000-8000-000000000001'
  );
  if not exists (
    select 1 from public.business_subscriptions
    where business_id='40000000-0000-4000-8000-000000000003'
      and status='suspended'
      and current_period_starts_at >= now()+interval '9 days 23 hours'
      and current_period_ends_at >= now()+interval '39 days 22 hours'
  ) then
    raise exception 'Payment approval must preserve a suspended shop and extend from its remaining paid expiry';
  end if;

  -- A JazzCash receipt already used by shop 1 cannot activate shop 2, even
  -- when the duplicate differs only by case and surrounding whitespace.
  begin
    perform public.approve_platform_subscription_payment(
      '50000000-0000-4000-8000-000000000006',
      '40000000-0000-4000-8000-000000000002','basic',1200,'jazzcash',' jz-test-002 ',15,
      '40000000-0000-4000-8000-000000000001'
    );
    raise exception 'Cross-shop duplicate JazzCash reference was accepted';
  exception when unique_violation then null; end;

  -- The same reference text under another provider is a separate namespace.
  perform public.approve_platform_subscription_payment(
    '50000000-0000-4000-8000-000000000007',
    '40000000-0000-4000-8000-000000000002','basic',1200,'easypaisa','JZ-TEST-002',15,
    '40000000-0000-4000-8000-000000000001'
  );
  begin
    perform public.approve_platform_subscription_payment(
      '50000000-0000-4000-8000-000000000008',
      '40000000-0000-4000-8000-000000000001','basic',1200,'easypaisa',' jz-test-002 ',15,
      '40000000-0000-4000-8000-000000000001'
    );
    raise exception 'Cross-shop duplicate Easypaisa reference was accepted';
  exception when unique_violation then null; end;

  perform public.approve_platform_subscription_payment(
    '50000000-0000-4000-8000-000000000009',
    '40000000-0000-4000-8000-000000000001','basic',1200,'bank_transfer','BNK-REF-777',15,
    '40000000-0000-4000-8000-000000000001'
  );
  begin
    perform public.approve_platform_subscription_payment(
      '50000000-0000-4000-8000-000000000010',
      '40000000-0000-4000-8000-000000000002','basic',1200,'bank_transfer','bnk-ref-777',15,
      '40000000-0000-4000-8000-000000000001'
    );
    raise exception 'Cross-shop duplicate bank reference was accepted';
  exception when unique_violation then null; end;
  begin
    perform public.approve_platform_subscription_payment(
      '50000000-0000-4000-8000-000000000003',
      '40000000-0000-4000-8000-000000000001','basic',0,'cash',null,30,
      '40000000-0000-4000-8000-000000000001'
    );
    raise exception 'Invalid amount was accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.approve_platform_subscription_payment(
      '50000000-0000-4000-8000-000000000004',
      '40000000-0000-4000-8000-000000000001','basic',1000,'bank_transfer','',30,
      '40000000-0000-4000-8000-000000000001'
    );
    raise exception 'Bank payment without a reference was accepted';
  exception when invalid_parameter_value then null; end;
end $$;

reset role;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.business_subscription_payments where business_id='40000000-0000-4000-8000-000000000001')<>3 then
    raise exception 'Business owner cannot read approved payment history';
  end if;
  begin
    delete from public.business_subscription_payments;
    raise exception 'Business owner unexpectedly deleted payment audit';
  exception when insufficient_privilege then null; end;
  begin
    update public.business_subscriptions set status='active';
    raise exception 'Business owner unexpectedly changed subscription status';
  exception when insufficient_privilege then null; end;
  begin
    perform public.approve_platform_subscription_payment(
      '50000000-0000-4000-8000-000000000099',
      '40000000-0000-4000-8000-000000000001','basic',2500,'cash',null,30,
      '40000000-0000-4000-8000-000000000001'
    );
    raise exception 'Authenticated role unexpectedly executed platform payment approval';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
