-- Verify trusted platform shop suspension/reactivation is audited and never grants free time.
begin;
insert into auth.users(id,raw_user_meta_data,email_confirmed_at)
values ('41000000-0000-4000-8000-000000000001','{}',now());
insert into public.business_groups(id,name)
values ('41000000-0000-4000-8000-000000000001','Shop Status Test Group');
insert into public.businesses(id,name,group_id)
values
 ('41000000-0000-4000-8000-000000000001','Trial Shop','41000000-0000-4000-8000-000000000001'),
 ('41000000-0000-4000-8000-000000000002','Expired Shop','41000000-0000-4000-8000-000000000001'),
 ('41000000-0000-4000-8000-000000000003','Paid Shop','41000000-0000-4000-8000-000000000001'),
 ('41000000-0000-4000-8000-000000000004','Legacy Shop','41000000-0000-4000-8000-000000000001');
insert into public.business_group_members(group_id,user_id,role)
values ('41000000-0000-4000-8000-000000000001','41000000-0000-4000-8000-000000000001','owner');
insert into public.business_members(business_id,user_id,role)
values
 ('41000000-0000-4000-8000-000000000001','41000000-0000-4000-8000-000000000001','admin'),
 ('41000000-0000-4000-8000-000000000002','41000000-0000-4000-8000-000000000001','admin'),
 ('41000000-0000-4000-8000-000000000003','41000000-0000-4000-8000-000000000001','admin'),
 ('41000000-0000-4000-8000-000000000004','41000000-0000-4000-8000-000000000001','admin');
insert into public.business_subscriptions(
 business_id,plan_code,status,trial_started_at,trial_ends_at,max_devices,legacy_grandfathered,
 current_period_starts_at,current_period_ends_at
) values
 ('41000000-0000-4000-8000-000000000001','trial','trialing',now(),now()+interval '5 days',1,false,null,null),
 ('41000000-0000-4000-8000-000000000002','basic','expired',now()-interval '40 days',now()-interval '26 days',1,false,null,null),
 ('41000000-0000-4000-8000-000000000003','pro','active',now()-interval '60 days',now()-interval '46 days',1,false,now()-interval '15 days',now()+interval '15 days'),
 ('41000000-0000-4000-8000-000000000004','basic','active',now()-interval '60 days',now()-interval '46 days',1,true,null,null);

select set_config('request.jwt.claim.role','service_role',true);
set local role service_role;
do $$
declare
 v_result jsonb;
 v_trial_end timestamptz;
 v_paid_end timestamptz;
begin
 select trial_ends_at into v_trial_end from public.business_subscriptions
 where business_id='41000000-0000-4000-8000-000000000001';
 v_result := public.set_platform_business_subscription_status(
  '41000000-0000-4000-8000-000000000001','suspend','41000000-0000-4000-8000-000000000001'
 );
 if v_result->>'status' <> 'suspended' then raise exception 'Shop was not suspended'; end if;
 if not exists(select 1 from public.business_subscription_admin_events where business_id='41000000-0000-4000-8000-000000000001' and action='suspend' and previous_status='trialing' and new_status='suspended') then
  raise exception 'Suspension audit event missing';
 end if;
 v_result := public.set_platform_business_subscription_status(
  '41000000-0000-4000-8000-000000000001','reactivate','41000000-0000-4000-8000-000000000001'
 );
 if v_result->>'status' <> 'trialing' then raise exception 'Valid remaining trial was not restored'; end if;
 if (select trial_ends_at from public.business_subscriptions where business_id='41000000-0000-4000-8000-000000000001') is distinct from v_trial_end then
  raise exception 'Reactivation unexpectedly extended the trial';
 end if;
 perform public.set_platform_business_subscription_status(
  '41000000-0000-4000-8000-000000000002','suspend','41000000-0000-4000-8000-000000000001'
 );
 v_result := public.set_platform_business_subscription_status(
  '41000000-0000-4000-8000-000000000002','reactivate','41000000-0000-4000-8000-000000000001'
 );
 if v_result->>'status' <> 'expired' then raise exception 'Expired shop was incorrectly granted access'; end if;
 select current_period_ends_at into v_paid_end from public.business_subscriptions
 where business_id='41000000-0000-4000-8000-000000000003';
 perform public.set_platform_business_subscription_status(
  '41000000-0000-4000-8000-000000000003','suspend','41000000-0000-4000-8000-000000000001'
 );
 v_result := public.set_platform_business_subscription_status(
  '41000000-0000-4000-8000-000000000003','reactivate','41000000-0000-4000-8000-000000000001'
 );
 if v_result->>'status' <> 'active' then raise exception 'Valid paid subscription was not restored'; end if;
 if (select current_period_ends_at from public.business_subscriptions where business_id='41000000-0000-4000-8000-000000000003') is distinct from v_paid_end then
  raise exception 'Reactivation unexpectedly extended paid expiry';
 end if;
 perform public.set_platform_business_subscription_status(
  '41000000-0000-4000-8000-000000000004','suspend','41000000-0000-4000-8000-000000000001'
 );
 if not (select legacy_grandfathered from public.business_subscriptions where business_id='41000000-0000-4000-8000-000000000004') then
  raise exception 'Reversible suspension cleared the legacy entitlement marker';
 end if;
 v_result := public.set_platform_business_subscription_status(
  '41000000-0000-4000-8000-000000000004','reactivate','41000000-0000-4000-8000-000000000001'
 );
 if v_result->>'status' <> 'active' then raise exception 'Legacy shop entitlement was lost after suspension'; end if;
 begin
  perform public.set_platform_business_subscription_status(
   '41000000-0000-4000-8000-000000000001','suspend',null
  );
  raise exception 'Missing admin identity was accepted';
 exception when invalid_parameter_value then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','41000000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
begin
 begin
  perform public.set_platform_business_subscription_status(
   '41000000-0000-4000-8000-000000000001','suspend','41000000-0000-4000-8000-000000000001'
  );
  raise exception 'Authenticated owner could call platform-only status RPC';
 exception when insufficient_privilege then null; end;
 begin
  update public.business_subscriptions set status='active'
   where business_id='41000000-0000-4000-8000-000000000001';
  raise exception 'Owner could directly alter subscription status';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
