-- Trusted platform-admin provisioning for an existing, verified owner account.
-- New/unregistered owners continue through the email-confirmed invitation flow.
-- A manually provisioned existing account receives no free trial; payment approval is required.
create table if not exists public.platform_business_provisioning_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  business_id uuid not null references public.businesses(id) on delete cascade,
  group_id uuid not null references public.business_groups(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id),
  owner_email text not null,
  owner_name text not null,
  business_name text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.platform_business_provisioning_events enable row level security;
revoke all on public.platform_business_provisioning_events from public, anon, authenticated;
grant all on public.platform_business_provisioning_events to service_role;

create or replace function public.provision_existing_business_owner(
  p_request_id uuid,
  p_owner_email text,
  p_owner_name text,
  p_business_name text,
  p_admin_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_email text := lower(pg_catalog.btrim(coalesce(p_owner_email,'')));
  v_owner_name text := pg_catalog.btrim(coalesce(p_owner_name,''));
  v_business_name text := pg_catalog.btrim(coalesce(p_business_name,''));
  v_owner_user_id uuid;
  v_group_id uuid;
  v_business_id uuid;
  v_existing public.platform_business_provisioning_events%rowtype;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Trusted server role required' using errcode = '42501';
  end if;
  if p_request_id is null or p_admin_user_id is null
     or length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
     or length(v_owner_name) not between 2 and 120
     or length(v_business_name) not between 2 and 120 then
    raise exception 'Owner and business details are invalid' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('platform-existing-owner:' || p_request_id::text, 0)
  );

  select * into v_existing
  from public.platform_business_provisioning_events
  where request_id = p_request_id;
  if found then
    if v_existing.owner_email <> v_email
       or v_existing.owner_name <> v_owner_name
       or v_existing.business_name <> v_business_name
       or v_existing.created_by <> p_admin_user_id then
      raise exception 'Idempotency key was already used with different owner or shop details'
        using errcode = '22023';
    end if;
    return jsonb_build_object(
      'created', true, 'reused', true,
      'business_id', v_existing.business_id,
      'group_id', v_existing.group_id,
      'owner_user_id', v_existing.owner_user_id,
      'subscription_status', 'expired'
    );
  end if;

  select u.id into v_owner_user_id
  from auth.users u
  where lower(u.email) = v_email
    and u.email_confirmed_at is not null
  order by u.created_at asc
  limit 1;
  if v_owner_user_id is null then
    raise exception 'A confirmed account for this email was not found. Send an owner invitation first.'
      using errcode = 'P0002';
  end if;

  insert into public.business_groups(name)
  values ('Al Syed Group')
  returning id into v_group_id;
  insert into public.businesses(name, group_id)
  values (v_business_name, v_group_id)
  returning id into v_business_id;
  insert into public.business_group_members(group_id, user_id, role)
  values (v_group_id, v_owner_user_id, 'owner');
  insert into public.business_members(business_id, user_id, role)
  values (v_business_id, v_owner_user_id, 'admin');
  insert into public.branches(business_id, name, code, is_default, is_active)
  values (v_business_id, 'Main Branch', 'MAIN', true, true);
  insert into public.business_settings(
    business_id, business_name, currency, date_format, invoice_footer, receipt_message
  ) values (
    v_business_id, v_business_name, 'PKR', 'DD/MM/YYYY',
    'Thank you for shopping with us.', 'Thank you for your purchase.'
  );

  -- No second free trial: the platform admin must record verified payment to activate it.
  insert into public.business_subscriptions(
    business_id, plan_code, status, trial_started_at, trial_ends_at,
    max_devices, legacy_grandfathered
  ) values (
    v_business_id, 'trial', 'expired',
    pg_catalog.now() - interval '14 days', pg_catalog.now(), 1, false
  );

  insert into public.platform_business_provisioning_events(
    request_id, business_id, group_id, owner_user_id, owner_email,
    owner_name, business_name, created_by
  ) values (
    p_request_id, v_business_id, v_group_id, v_owner_user_id, v_email,
    v_owner_name, v_business_name, p_admin_user_id
  );

  return jsonb_build_object(
    'created', true, 'reused', false,
    'business_id', v_business_id,
    'group_id', v_group_id,
    'owner_user_id', v_owner_user_id,
    'subscription_status', 'expired'
  );
end;
$function$;

revoke all on function public.provision_existing_business_owner(uuid,text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.provision_existing_business_owner(uuid,text,text,text,uuid)
  to service_role;
comment on function public.provision_existing_business_owner(uuid,text,text,text,uuid) is
  'Creates a new shop for an already email-confirmed account through a trusted server-admin flow. No free trial is granted; payment approval is required before operational writes.';
