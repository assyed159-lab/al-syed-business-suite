-- Verify operational writes require a user-bound token and an active device slot.
begin;

insert into auth.users(id,raw_user_meta_data,email_confirmed_at) values
 ('80000000-0000-4000-8000-000000000001','{}',now()),
 ('80000000-0000-4000-8000-000000000002','{}',now());
insert into public.business_groups(id,name)
values ('80000000-0000-4000-8000-000000000001','Device Token Test Group');
insert into public.businesses(id,name,group_id)
values ('80000000-0000-4000-8000-000000000001','Device Token Test Shop','80000000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role) values
 ('80000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','admin'),
 ('80000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000002','staff');
insert into public.business_subscriptions(
 business_id,plan_code,status,trial_started_at,trial_ends_at,max_devices
) values (
 '80000000-0000-4000-8000-000000000001','trial','trialing',
 now()-interval '1 day',now()+interval '13 days',2
);

select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
declare v_result jsonb;
begin
  v_result := public.activate_business_device(
    '80000000-0000-4000-8000-000000000001',
    '81000000-0000-4000-8000-000000000001',
    'Owner browser'
  );
  if coalesce((v_result->>'licensed')::boolean,false) is not true then
    raise exception 'Owner could not activate the device slot';
  end if;
end $$;
reset role;

insert into public.business_device_tokens(
 business_id,device_id,user_id,token_hash
) values (
 '80000000-0000-4000-8000-000000000001',
 '81000000-0000-4000-8000-000000000001',
 '80000000-0000-4000-8000-000000000001',
 public.hash_business_device_token('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
);

create table public.device_session_token_probe(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null
);
alter table public.device_session_token_probe enable row level security;
create policy device_session_token_probe_insert on public.device_session_token_probe
  for insert to authenticated with check (true);
grant insert on public.device_session_token_probe to authenticated;
create trigger enforce_active_business_subscription
  before insert or update or delete on public.device_session_token_probe
  for each row execute function public.enforce_active_business_subscription_for_write();
create trigger enforce_business_device_session_token
  before insert or update or delete on public.device_session_token_probe
  for each row execute function public.enforce_business_device_session_token();

select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
select set_config('request.headers','{"x-client-info":"al-syed-business-suite; device-token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}',true);
set local role authenticated;
do $$
declare v_blocked boolean;
begin
  insert into public.device_session_token_probe(business_id)
  values ('80000000-0000-4000-8000-000000000001');

  v_blocked := false;
  perform set_config('request.headers','{}',true);
  begin
    insert into public.device_session_token_probe(business_id)
    values ('80000000-0000-4000-8000-000000000001');
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Write without device token was accepted'; end if;

  v_blocked := false;
  perform set_config('request.headers','{"x-client-info":"al-syed-business-suite; device-token=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}',true);
  begin
    insert into public.device_session_token_probe(business_id)
    values ('80000000-0000-4000-8000-000000000001');
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Write with an unknown device token was accepted'; end if;

  v_blocked := false;
  perform set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000002',true);
  perform set_config('request.headers','{"x-client-info":"al-syed-business-suite; device-token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}',true);
  begin
    insert into public.device_session_token_probe(business_id)
    values ('80000000-0000-4000-8000-000000000001');
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Device token was accepted for a different user'; end if;
end $$;
reset role;

-- An already activated device can still sign in after expiry for billing recovery,
-- but no new device can be activated and operational writes remain entitlement-blocked.
update public.business_subscriptions
set status='active', current_period_ends_at=now()-interval '1 second'
where business_id='80000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
declare v_result jsonb; v_blocked boolean;
begin
  v_result := public.activate_business_device(
    '80000000-0000-4000-8000-000000000001',
    '81000000-0000-4000-8000-000000000001',
    'Owner browser'
  );
  if coalesce((v_result->>'reused')::boolean,false) is not true then
    raise exception 'Expired subscription blocked an existing device recovery sign-in';
  end if;
  v_blocked := false;
  begin
    perform public.activate_business_device(
      '80000000-0000-4000-8000-000000000001',
      '81000000-0000-4000-8000-000000000002',
      'New browser'
    );
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expired subscription allowed a new device slot'; end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select public.deactivate_business_device(
 '80000000-0000-4000-8000-000000000001',
 '81000000-0000-4000-8000-000000000001'
);
do $$
declare v_blocked boolean;
begin
  v_blocked := false;
  begin
    insert into public.device_session_token_probe(business_id)
    values ('80000000-0000-4000-8000-000000000001');
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Revoked device was still allowed to write'; end if;
end $$;

do $$
declare v_blocked boolean;
begin
  v_blocked := false;
  begin
    perform public.activate_business_device(
      '80000000-0000-4000-8000-000000000001',
      '81000000-0000-4000-8000-000000000001',
      'Owner browser'
    );
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Revoked installation silently reactivated on login'; end if;
end $$;
reset role;
rollback;
