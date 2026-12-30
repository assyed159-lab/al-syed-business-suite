-- Verify database expiry enforcement is visible to staff writes despite subscription RLS.
begin;

insert into auth.users(id,raw_user_meta_data,email_confirmed_at) values
 ('60000000-0000-4000-8000-000000000010','{}',now()),
 ('60000000-0000-4000-8000-000000000011','{}',now());
insert into public.business_groups(id,name)
values ('60000000-0000-4000-8000-000000000010','Entitlement Test Group');
insert into public.businesses(id,name,group_id) values
 ('60000000-0000-4000-8000-000000000010','Expired Trial Shop','60000000-0000-4000-8000-000000000010'),
 ('60000000-0000-4000-8000-000000000011','Active Trial Shop','60000000-0000-4000-8000-000000000010'),
 ('60000000-0000-4000-8000-000000000012','Expired Paid Shop','60000000-0000-4000-8000-000000000010'),
 ('60000000-0000-4000-8000-000000000013','Active Paid Shop','60000000-0000-4000-8000-000000000010'),
 ('60000000-0000-4000-8000-000000000014','Missing Subscription Shop','60000000-0000-4000-8000-000000000010');
insert into public.business_members(business_id,user_id,role)
select b.id,'60000000-0000-4000-8000-000000000011','staff'
from public.businesses b where b.group_id='60000000-0000-4000-8000-000000000010';
insert into public.business_subscriptions(
 business_id,plan_code,status,trial_started_at,trial_ends_at,max_devices,current_period_ends_at
) values
 ('60000000-0000-4000-8000-000000000010','trial','trialing',now()-interval '15 days',now()-interval '1 day',1,null),
 ('60000000-0000-4000-8000-000000000011','trial','trialing',now()-interval '1 day',now()+interval '1 day',1,null),
 ('60000000-0000-4000-8000-000000000012','basic','active',now()-interval '15 days',now()-interval '1 day',1,now()-interval '1 second'),
 ('60000000-0000-4000-8000-000000000013','basic','active',now()-interval '15 days',now()-interval '1 day',1,now()+interval '1 day');

create table public.entitlement_test_probe(id uuid primary key default gen_random_uuid(),business_id uuid not null);
alter table public.entitlement_test_probe enable row level security;
create policy entitlement_test_probe_staff_insert on public.entitlement_test_probe
  for insert to authenticated with check (true);
grant insert on public.entitlement_test_probe to authenticated;
create trigger enforce_active_business_subscription
  before insert or update or delete on public.entitlement_test_probe
  for each row execute function public.enforce_active_business_subscription_for_write();

-- Confirm the fixture's ordinary staff user cannot read the subscription row directly.
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000011',true);
set local role authenticated;
do $$
declare v_blocked boolean;
begin
  if (select count(*) from public.business_subscriptions
      where business_id='60000000-0000-4000-8000-000000000010') <> 0 then
    raise exception 'Staff unexpectedly read a business subscription row';
  end if;

  v_blocked := false;
  begin
    insert into public.entitlement_test_probe(business_id)
    values ('60000000-0000-4000-8000-000000000010');
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expired trial write was not blocked for staff'; end if;

  v_blocked := false;
  begin
    insert into public.entitlement_test_probe(business_id)
    values ('60000000-0000-4000-8000-000000000012');
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expired paid write was not blocked for staff'; end if;

  insert into public.entitlement_test_probe(business_id)
  values ('60000000-0000-4000-8000-000000000011');
  insert into public.entitlement_test_probe(business_id)
  values ('60000000-0000-4000-8000-000000000013');
  insert into public.entitlement_test_probe(business_id)
  values ('60000000-0000-4000-8000-000000000001');

  v_blocked := false;
  begin
    insert into public.entitlement_test_probe(business_id)
    values ('60000000-0000-4000-8000-000000000014');
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'New business without subscription row was not blocked'; end if;
end $$;
rollback;
