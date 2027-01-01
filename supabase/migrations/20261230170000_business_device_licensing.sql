-- Per-business browser/PWA installation limits. This is an installation ID,
-- not a hardware fingerprint; cryptographic session-token binding is a separate gate.
create table if not exists public.business_device_activations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  device_id uuid not null,
  device_name text not null default 'Web browser',
  activated_by uuid not null references auth.users(id),
  activated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  is_active boolean not null default true,
  unique (business_id, device_id)
);

create index if not exists business_device_activations_active_idx
  on public.business_device_activations(business_id, is_active);

alter table public.business_device_activations enable row level security;
drop policy if exists "Business members can view device activations" on public.business_device_activations;
drop policy if exists "Business admins can view device activations" on public.business_device_activations;
create policy "Business admins can view device activations"
  on public.business_device_activations for select
  using (public.is_business_admin(business_id));

revoke all on public.business_device_activations from public, anon;
revoke insert, update, delete on public.business_device_activations from authenticated;
grant select on public.business_device_activations to authenticated;
grant all on public.business_device_activations to service_role;

create or replace function public.activate_business_device(
  p_business_id uuid,
  p_device_id uuid,
  p_device_name text default 'Web browser'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscription public.business_subscriptions%rowtype;
  v_activation public.business_device_activations%rowtype;
  v_active_count integer;
  v_license_valid boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_business_id is null or p_device_id is null then
    raise exception 'Business and device identifiers are required' using errcode = '22023';
  end if;
  if not public.is_business_member(p_business_id) then
    raise exception 'Business membership required' using errcode = '42501';
  end if;

  -- Serialize activation attempts for a business and protect the device-count check.
  select * into v_subscription
  from public.business_subscriptions
  where business_id = p_business_id
  for update;

  if not found then
    raise exception 'Business subscription record is missing. Contact Al Syed support.'
      using errcode = 'P0001';
  end if;

  v_license_valid :=
    (v_subscription.legacy_grandfathered and v_subscription.status = 'active')
    or (v_subscription.status = 'trialing' and v_subscription.trial_ends_at > pg_catalog.now())
    or (v_subscription.status = 'active' and v_subscription.current_period_ends_at > pg_catalog.now());

  if not v_license_valid then
    raise exception 'Business subscription is not active. Renew the plan to activate devices.'
      using errcode = 'P0001';
  end if;

  select * into v_activation
  from public.business_device_activations
  where business_id = p_business_id and device_id = p_device_id;

  if found and v_activation.is_active then
    update public.business_device_activations
    set last_seen_at = pg_catalog.now(),
        device_name = left(coalesce(nullif(trim(p_device_name), ''), 'Web browser'), 80)
    where id = v_activation.id;
    return jsonb_build_object('success', true, 'licensed', true, 'device_id', p_device_id, 'reused', true);
  end if;

  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business owner/admin can activate a new device'
      using errcode = '42501';
  end if;

  select count(*)::integer into v_active_count
  from public.business_device_activations
  where business_id = p_business_id and is_active = true;

  if v_active_count >= v_subscription.max_devices then
    raise exception 'Device limit reached. Deactivate an old device or add a license.'
      using errcode = 'P0001';
  end if;

  insert into public.business_device_activations(
    business_id, device_id, device_name, activated_by, activated_at, last_seen_at, is_active
  )
  values (
    p_business_id,
    p_device_id,
    left(coalesce(nullif(trim(p_device_name), ''), 'Web browser'), 80),
    auth.uid(),
    pg_catalog.now(),
    pg_catalog.now(),
    true
  )
  on conflict (business_id, device_id)
  do update set
    device_name = excluded.device_name,
    activated_by = excluded.activated_by,
    activated_at = pg_catalog.now(),
    last_seen_at = pg_catalog.now(),
    is_active = true;

  return jsonb_build_object('success', true, 'licensed', true, 'device_id', p_device_id, 'reused', false);
end;
$function$;

create or replace function public.deactivate_business_device(
  p_business_id uuid,
  p_device_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_changed integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_business_id is null or p_device_id is null then
    raise exception 'Business and device identifiers are required' using errcode = '22023';
  end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business owner/admin can deactivate a device'
      using errcode = '42501';
  end if;

  update public.business_device_activations
  set is_active = false, last_seen_at = pg_catalog.now()
  where business_id = p_business_id
    and device_id = p_device_id
    and is_active = true;
  get diagnostics v_changed = row_count;

  return jsonb_build_object('success', true, 'deactivated', v_changed > 0);
end;
$function$;

revoke all on function public.activate_business_device(uuid,uuid,text) from public, anon;
grant execute on function public.activate_business_device(uuid,uuid,text) to authenticated;
revoke all on function public.deactivate_business_device(uuid,uuid) from public, anon;
grant execute on function public.deactivate_business_device(uuid,uuid) to authenticated;

comment on table public.business_device_activations is
  'Per-business browser/PWA installation slots. Device IDs are random installation identifiers, not hardware fingerprints; token binding is a separate release gate.';
