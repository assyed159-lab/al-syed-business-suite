-- Verify only explicit owner-signup metadata provisions a workspace and a 14-day trial.
begin;
insert into auth.users(id,raw_user_meta_data,email_confirmed_at) values (
  '10000000-0000-4000-8000-000000000001',
  '{"onboarding_type":"business_owner","full_name":"Test Owner","business_name":"Synthetic Test Shop","group_name":"Al Syed Group"}',
  null
);
do $$
begin
  if exists(select 1 from public.business_groups where name='Al Syed Group') then raise exception 'Unconfirmed signup must not provision a workspace'; end if;
end $$;
update auth.users set email_confirmed_at=now() where id='10000000-0000-4000-8000-000000000001';
-- Replaying the confirmation trigger must not create a second workspace or trial.
update auth.users set email_confirmed_at=email_confirmed_at where id='10000000-0000-4000-8000-000000000001';
do $$
declare
  v_business_id uuid;
  v_group_id uuid;
  v_started timestamptz;
  v_ends timestamptz;
begin
  select id,group_id into v_business_id,v_group_id from public.businesses where name='Synthetic Test Shop';
  if v_business_id is null or v_group_id is null then raise exception 'Owner signup did not create group/business'; end if;
  if not exists(select 1 from public.business_group_members where group_id=v_group_id and user_id='10000000-0000-4000-8000-000000000001' and role='owner') then raise exception 'Group owner membership missing'; end if;
  if not exists(select 1 from public.business_members where business_id=v_business_id and user_id='10000000-0000-4000-8000-000000000001' and role='admin') then raise exception 'Business admin membership missing'; end if;
  if not exists(select 1 from public.branches where business_id=v_business_id and code='MAIN' and is_default and is_active) then raise exception 'Default branch missing'; end if;
  if not exists(select 1 from public.business_settings where business_id=v_business_id and currency='PKR' and date_format='DD/MM/YYYY') then raise exception 'PKR business settings missing'; end if;
  select trial_started_at,trial_ends_at into v_started,v_ends from public.business_subscriptions where business_id=v_business_id;
  if v_started is null or v_ends is null or v_ends < v_started + interval '13 days 23 hours' or v_ends > v_started + interval '14 days 1 hour' then raise exception 'Trial is not 14 days: %, %',v_started,v_ends; end if;
  if (select max_devices from public.business_subscriptions where business_id=v_business_id)<>1 then raise exception 'Initial device allowance must be one'; end if;
  if (select count(*) from public.business_groups)<>2
     or (select count(*) from public.businesses)<>2
     or (select count(*) from public.business_subscriptions)<>1 then
    raise exception 'Repeated confirmation created duplicate group, business or trial';
  end if;
end $$;
insert into auth.users(id,raw_user_meta_data,email_confirmed_at) values ('10000000-0000-4000-8000-000000000002','{"full_name":"Ordinary User"}',now());
do $$
begin
  if exists(select 1 from public.business_groups where name='Ordinary User') then raise exception 'Non-owner signup unexpectedly created a group'; end if;
  if (select count(*) from public.businesses)<>2 then raise exception 'Non-owner signup unexpectedly created a business'; end if;
end $$;
-- Create a real staff membership so the subscription RLS assertion exercises the staff policy path.
insert into auth.users(id,raw_user_meta_data,email_confirmed_at)
values ('10000000-0000-4000-8000-000000000003','{"full_name":"Synthetic Staff"}',now());
insert into public.business_members(business_id,user_id,role)
select id,'10000000-0000-4000-8000-000000000003','staff'
from public.businesses where name='Synthetic Test Shop';

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.business_subscriptions)<>1 then raise exception 'Owner cannot read own subscription'; end if;
  begin
    update public.business_subscriptions set max_devices=99;
    raise exception 'Authenticated user unexpectedly changed subscription';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.business_subscriptions(business_id,trial_ends_at)
    values ('20000000-0000-4000-8000-000000000001',now()+interval '14 days');
    raise exception 'Authenticated user unexpectedly inserted a subscription';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.business_subscriptions;
    raise exception 'Authenticated user unexpectedly deleted a subscription';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$
begin
  if (select count(*) from public.business_subscriptions) <> 0 then
    raise exception 'Ordinary staff must not read subscription or billing metadata';
  end if;
end $$;
reset role;
rollback;
