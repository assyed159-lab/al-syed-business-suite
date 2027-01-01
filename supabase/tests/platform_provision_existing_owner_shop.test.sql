-- Existing verified owner provisioning is server-only, idempotent and never grants a second trial.
begin;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at,created_at) values
  ('10000000-0000-4000-8000-000000000011','existing.owner@example.com','{"full_name":"Existing Owner"}',now(),now()),
  ('10000000-0000-4000-8000-000000000012','unverified.owner@example.com','{"full_name":"Unverified Owner"}',null,now()),
  ('10000000-0000-4000-8000-000000000099','platform.admin@example.com','{"full_name":"Platform Admin"}',now(),now());

select set_config('request.jwt.claim.role','service_role',true);
set local role service_role;
select public.provision_existing_business_owner(
  '70000000-0000-4000-8000-000000000001',
  'Existing.Owner@example.com','Existing Owner','Cash Customer Shop',
  '10000000-0000-4000-8000-000000000099'
);
select public.provision_existing_business_owner(
  '70000000-0000-4000-8000-000000000001',
  'existing.owner@example.com','Existing Owner','Cash Customer Shop',
  '10000000-0000-4000-8000-000000000099'
);
reset role;
do $$
declare
  v_business_id uuid;
  v_group_id uuid;
begin
  select business_id,group_id into v_business_id,v_group_id
  from public.platform_business_provisioning_events
  where request_id='70000000-0000-4000-8000-000000000001';
  if v_business_id is null or v_group_id is null then raise exception 'Existing owner shop was not provisioned'; end if;
  if not exists(select 1 from public.business_members where business_id=v_business_id and user_id='10000000-0000-4000-8000-000000000011' and role='admin') then raise exception 'Existing owner admin membership missing'; end if;
  if not exists(select 1 from public.business_group_members where group_id=v_group_id and user_id='10000000-0000-4000-8000-000000000011' and role='owner') then raise exception 'Existing owner group membership missing'; end if;
  if not exists(select 1 from public.branches where business_id=v_business_id and code='MAIN' and is_default and is_active) then raise exception 'Default branch missing'; end if;
  if not exists(select 1 from public.business_settings where business_id=v_business_id and currency='PKR') then raise exception 'PKR business settings missing'; end if;
  if not exists(select 1 from public.business_subscriptions where business_id=v_business_id and status='expired' and not legacy_grandfathered and trial_ends_at <= now()) then raise exception 'Manual shop must not receive a free trial'; end if;
  if (select count(*) from public.platform_business_provisioning_events where request_id='70000000-0000-4000-8000-000000000001')<>1 then raise exception 'Idempotent retry created duplicate audit event'; end if;
end $$;
set local role service_role;
do $$
begin
  begin
    perform public.provision_existing_business_owner(
      '70000000-0000-4000-8000-000000000001',
      'different@example.com','Different Owner','Different Shop',
      '10000000-0000-4000-8000-000000000099'
    );
    raise exception 'Changed payload reused an existing idempotency key';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.provision_existing_business_owner(
      '70000000-0000-4000-8000-000000000002',
      'unverified.owner@example.com','Unverified Owner','Unverified Shop',
      '10000000-0000-4000-8000-000000000099'
    );
    raise exception 'Unverified account was provisioned';
  exception when no_data_found then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
do $$
begin
  if has_function_privilege('authenticated','public.provision_existing_business_owner(uuid,text,text,text,uuid)','EXECUTE') then
    raise exception 'Authenticated role can execute admin provisioning RPC';
  end if;
end $$;
reset role;
rollback;
