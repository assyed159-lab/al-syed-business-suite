-- Bind each paid/trial business license to a limited number of browser/PWA installations.
-- Device identifiers are random per business and browser storage; this is an installation
-- binding, not hardware fingerprinting.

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

revoke all on public.business_device_activations from anon;
revoke insert, update, delete on public.business_device_activations from authenticated;
grant select on public.business_device_activations to authenticated;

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
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_device_id is null then
    raise exception 'Business and device identifiers are required';
  end if;
  if not public.is_business_member(p_business_id) then
    raise exception 'Business membership required';
  end if;

  select * into v_subscription
  from public.business_subscriptions
  where business_id = p_business_id
  for update;

  if not found then
    -- Existing businesses without a subscription row remain grandfathered
    -- until their subscription is explicitly provisioned.
    return jsonb_build_object('success', true, 'licensed', false, 'legacy', true);
  end if;

  if v_subscription.status = 'trialing' and v_subscription.trial_ends_at <= now() then
    raise exception 'Free trial expired. A paid subscription is required.';
  end if;
  if v_subscription.status not in ('trialing','active') then
    raise exception 'Business subscription is not active.';
  end if;

  select * into v_activation
  from public.business_device_activations
  where business_id = p_business_id and device_id = p_device_id;

  if found and v_activation.is_active then
    update public.business_device_activations
    set last_seen_at = now(),
        device_name = left(coalesce(nullif(trim(p_device_name), ''), 'Web browser'), 80)
    where id = v_activation.id;
    return jsonb_build_object('success', true, 'licensed', true, 'device_id', p_device_id);
  end if;

  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business owner/admin can activate a new device';
  end if;

  select count(*)::integer into v_active_count
  from public.business_device_activations
  where business_id = p_business_id and is_active = true;

  if v_active_count >= v_subscription.max_devices then
    raise exception 'Device limit reached. Deactivate an old device or add a license.';
  end if;

  insert into public.business_device_activations(
    business_id, device_id, device_name, activated_by, activated_at, last_seen_at, is_active
  )
  values (
    p_business_id,
    p_device_id,
    left(coalesce(nullif(trim(p_device_name), ''), 'Web browser'), 80),
    auth.uid(),
    now(),
    now(),
    true
  )
  on conflict (business_id, device_id)
  do update set
    device_name = excluded.device_name,
    activated_by = excluded.activated_by,
    activated_at = now(),
    last_seen_at = now(),
    is_active = true;

  return jsonb_build_object('success', true, 'licensed', true, 'device_id', p_device_id);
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
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_device_id is null then
    raise exception 'Business and device identifiers are required';
  end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business owner/admin can deactivate a device';
  end if;

  update public.business_device_activations
  set is_active = false, last_seen_at = now()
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
