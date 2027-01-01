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

-- The schema rollout is non-disruptive by default: an existing client without a
-- device token can continue operating until the owner activates enforcement.
do $$
begin
  if (select is_enabled from public.business_device_session_enforcement where id=true) is distinct from false then
    raise exception 'Device-session enforcement must default to disabled';
  end if;
end $$;
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
select set_config('request.headers','{}',true);
set local role authenticated;
insert into public.device_session_token_probe(business_id)
values ('80000000-0000-4000-8000-000000000001');
reset role;

-- Enforcement is an explicit owner-controlled activation after client rollout.
update public.business_device_session_enforcement
set is_enabled=true, updated_at=now()
where id=true;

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

-- A second staff account may reuse the same already-licensed browser installation.
-- Its token replaces the previous user binding; switching back must re-enroll and
-- restore the first user's token before that user's writes are accepted again.
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000002',true);
set local role authenticated;
do $staff_reuses_existing_device$
declare v_result jsonb;
begin
  v_result := public.activate_business_device(
    '80000000-0000-4000-8000-000000000001',
    '81000000-0000-4000-8000-000000000001',
    'Shared shop browser'
  );
  if coalesce((v_result->>'reused')::boolean,false) is not true then
    raise exception 'Staff could not reuse an already activated shared browser';
  end if;
end $staff_reuses_existing_device$;
reset role;

update public.business_device_tokens
set user_id='80000000-0000-4000-8000-000000000002',
    token_hash=public.hash_business_device_token('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'),
    revoked_at=null
where business_id='80000000-0000-4000-8000-000000000001'
  and device_id='81000000-0000-4000-8000-000000000001';

select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000002',true);
select set_config('request.headers','{"x-client-info":"al-syed-business-suite; device-token=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}',true);
set local role authenticated;
insert into public.device_session_token_probe(business_id)
values ('80000000-0000-4000-8000-000000000001');

do $previous_user_token_is_rejected$
declare v_blocked boolean;
begin
  v_blocked := false;
  perform set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
  perform set_config('request.headers','{"x-client-info":"al-syed-business-suite; device-token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}',true);
  begin
    insert into public.device_session_token_probe(business_id)
    values ('80000000-0000-4000-8000-000000000001');
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Previous user token remained valid after shared-browser account switch'; end if;
end $previous_user_token_is_rejected$;
reset role;

-- Simulate the first user signing back into the same browser and receiving a fresh binding.
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $owner_reenrolls_shared_device$
declare v_result jsonb;
begin
  v_result := public.activate_business_device(
    '80000000-0000-4000-8000-000000000001',
    '81000000-0000-4000-8000-000000000001',
    'Shared shop browser'
  );
  if coalesce((v_result->>'reused')::boolean,false) is not true then
    raise exception 'Owner could not reuse the shared browser device slot';
  end if;
end $owner_reenrolls_shared_device$;
reset role;

update public.business_device_tokens
set user_id='80000000-0000-4000-8000-000000000001',
    token_hash=public.hash_business_device_token('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
    revoked_at=null
where business_id='80000000-0000-4000-8000-000000000001'
  and device_id='81000000-0000-4000-8000-000000000001';

select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
select set_config('request.headers','{"x-client-info":"al-syed-business-suite; device-token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}',true);
set local role authenticated;
insert into public.device_session_token_probe(business_id)
values ('80000000-0000-4000-8000-000000000001');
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
