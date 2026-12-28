-- Trusted platform-admin cash-sale provisioning. Invited owners set their own passwords;
-- no passwords or service-role credentials are ever handled by the browser.
create table if not exists public.platform_manual_shop_registry (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id),
  owner_email text not null,
  owner_name text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint platform_manual_shop_registry_email_check
    check (char_length(trim(owner_email)) between 5 and 254),
  constraint platform_manual_shop_registry_name_check
    check (char_length(trim(owner_name)) between 2 and 120)
);
create unique index if not exists platform_manual_shop_registry_owner_email_uidx
  on public.platform_manual_shop_registry(lower(owner_email));
alter table public.platform_manual_shop_registry enable row level security;
revoke all on public.platform_manual_shop_registry from public, anon, authenticated;

create or replace function public.provision_platform_manual_shop(
  p_owner_user_id uuid,
  p_owner_email text,
  p_owner_name text,
  p_group_name text,
  p_business_name text,
  p_plan_code text,
  p_period_days integer,
  p_max_devices integer,
  p_operator_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_group_id uuid;
  v_business_id uuid;
  v_email text := lower(trim(coalesce(p_owner_email,'')));
  v_owner_name text := left(trim(coalesce(p_owner_name,'')),120);
  v_group_name text := left(trim(coalesce(p_group_name,'')),120);
  v_business_name text := left(trim(coalesce(p_business_name,'')),120);
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Trusted server role required';
  end if;
  if p_operator_id is null or not exists (
    select 1 from auth.users u
    where u.id=p_operator_id
      and coalesce(u.raw_app_meta_data->>'platform_admin','false')='true'
  ) then
    raise exception 'Trusted platform administrator required';
  end if;
  if p_owner_user_id is null or not exists (
    select 1 from auth.users u where u.id=p_owner_user_id and lower(u.email)=v_email
  ) then
    raise exception 'Invited owner account could not be verified';
  end if;
  if v_email='' or length(v_email)>254 or position('@' in v_email)<2
     or length(v_owner_name)<2 or length(v_group_name)<2 or length(v_business_name)<2 then
    raise exception 'Valid owner and shop details are required';
  end if;
  if p_plan_code not in ('basic','pro')
     or p_period_days is null or p_period_days<1 or p_period_days>3660
     or p_max_devices is null or p_max_devices<1 or p_max_devices>100 then
    raise exception 'Plan, subscription duration or device limit is invalid';
  end if;
  if exists(select 1 from public.platform_manual_shop_registry where owner_email=v_email) then
    raise exception 'This email already has a manually registered shop';
  end if;
  insert into public.business_groups(name) values(v_group_name) returning id into v_group_id;
  insert into public.businesses(name,group_id) values(v_business_name,v_group_id) returning id into v_business_id;
  insert into public.business_subscriptions(
    business_id,plan_code,status,trial_started_at,trial_ends_at,max_devices,
    current_period_starts_at,current_period_ends_at
  ) values(
    v_business_id,p_plan_code,'active',null,null,p_max_devices,
    now(),now()+make_interval(days=>p_period_days)
  );
  insert into public.business_group_members(group_id,user_id,role)
  values(v_group_id,p_owner_user_id,'owner');
  insert into public.business_members(business_id,user_id,role)
  values(v_business_id,p_owner_user_id,'admin');
  insert into public.branches(business_id,name,code,is_default,is_active)
  values(v_business_id,'Main Branch','MAIN',true,true);
  insert into public.business_settings(
    business_id,business_name,currency,date_format,invoice_footer,receipt_message
  ) values(
    v_business_id,v_business_name,'PKR','DD/MM/YYYY',
    'Thank you for shopping with us.','Thank you for your purchase.'
  );
  insert into public.platform_manual_shop_registry(
    business_id,owner_user_id,owner_email,owner_name,created_by
  ) values(v_business_id,p_owner_user_id,v_email,v_owner_name,p_operator_id);
  return jsonb_build_object(
    'success',true,'business_id',v_business_id,'group_id',v_group_id,
    'status','active','plan_code',p_plan_code,'period_days',p_period_days,
    'max_devices',p_max_devices
  );
end;
$function$;
revoke all on function public.provision_platform_manual_shop(uuid,text,text,text,text,text,integer,integer,uuid)
  from public,anon,authenticated;
grant execute on function public.provision_platform_manual_shop(uuid,text,text,text,text,text,integer,integer,uuid)
  to service_role;

create or replace function public.set_platform_manual_shop_license(
  p_business_id uuid,
  p_status text,
  p_period_days integer,
  p_max_devices integer,
  p_operator_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscription public.business_subscriptions%rowtype;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Trusted server role required';
  end if;
  if p_operator_id is null or not exists (
    select 1 from auth.users u
    where u.id=p_operator_id
      and coalesce(u.raw_app_meta_data->>'platform_admin','false')='true'
  ) then
    raise exception 'Trusted platform administrator required';
  end if;
  if p_status is null or p_status not in ('active','suspended') then
    raise exception 'Only active or suspended license states are supported';
  end if;
  if p_status='active' and (
    p_period_days is null or p_period_days<1 or p_period_days>3660
    or p_max_devices is null or p_max_devices<1 or p_max_devices>100
  ) then
    raise exception 'Activation requires valid subscription days and device limit';
  end if;
  select bs.* into v_subscription
  from public.business_subscriptions bs
  join public.platform_manual_shop_registry r on r.business_id=bs.business_id
  where bs.business_id=p_business_id
  for update;
  if not found then raise exception 'Manual shop not found'; end if;
  if p_status='active' then
    update public.business_subscriptions
    set status='active',current_period_starts_at=now(),
        current_period_ends_at=now()+make_interval(days=>p_period_days),
        max_devices=p_max_devices,updated_at=now()
    where business_id=p_business_id;
  else
    update public.business_subscriptions
    set status='suspended',updated_at=now()
    where business_id=p_business_id;
  end if;
  return jsonb_build_object('success',true,'business_id',p_business_id,'status',p_status);
end;
$function$;
revoke all on function public.set_platform_manual_shop_license(uuid,text,integer,integer,uuid)
  from public,anon,authenticated;
grant execute on function public.set_platform_manual_shop_license(uuid,text,integer,integer,uuid)
  to service_role;

comment on table public.platform_manual_shop_registry is
  'Private registry for platform-admin cash-sale shop provisioning; readable only through trusted Edge Function service role.';
