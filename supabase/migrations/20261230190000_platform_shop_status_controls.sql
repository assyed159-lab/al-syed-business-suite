-- Trusted platform-admin suspend/reactivate controls for business subscriptions.
-- Candidate migration: isolated testing and owner approval required before production.
create table if not exists public.business_subscription_admin_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  action text not null check (action in ('suspend','reactivate')),
  previous_status text not null,
  new_status text not null,
  admin_user_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.business_subscription_admin_events enable row level security;
revoke all on public.business_subscription_admin_events from public, anon, authenticated;
grant all on public.business_subscription_admin_events to service_role;

create or replace function public.set_platform_business_subscription_status(
  p_business_id uuid,
  p_action text,
  p_admin_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscription public.business_subscriptions%rowtype;
  v_new_status text;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'Trusted server role required' using errcode = '42501';
  end if;
  if p_business_id is null or p_admin_user_id is null
     or p_action not in ('suspend','reactivate') then
    raise exception 'Business, administrator and valid action are required' using errcode = '22023';
  end if;

  select * into v_subscription
  from public.business_subscriptions
  where business_id = p_business_id
  for update;
  if not found then
    raise exception 'Business subscription record not found' using errcode = 'P0002';
  end if;

  if p_action = 'suspend' then
    if v_subscription.status = 'cancelled' then
      raise exception 'Cancelled subscriptions cannot be suspended' using errcode = '22023';
    end if;
    v_new_status := 'suspended';
  else
    if v_subscription.status <> 'suspended' then
      raise exception 'Only a suspended subscription can be reactivated' using errcode = '22023';
    end if;
    v_new_status := case
      when v_subscription.legacy_grandfathered then 'active'
      when v_subscription.current_period_ends_at > pg_catalog.now() then 'active'
      when v_subscription.trial_ends_at > pg_catalog.now() then 'trialing'
      else 'expired'
    end;
  end if;

  update public.business_subscriptions
  set status = v_new_status, updated_at = pg_catalog.now()
  where business_id = p_business_id;

  insert into public.business_subscription_admin_events(
    business_id, action, previous_status, new_status, admin_user_id
  ) values (
    p_business_id, p_action, v_subscription.status, v_new_status, p_admin_user_id
  );

  return jsonb_build_object(
    'business_id', p_business_id,
    'action', p_action,
    'previous_status', v_subscription.status,
    'status', v_new_status
  );
end;
$function$;
revoke all on function public.set_platform_business_subscription_status(uuid,text,uuid)
  from public, anon, authenticated;
grant execute on function public.set_platform_business_subscription_status(uuid,text,uuid)
  to service_role;
comment on function public.set_platform_business_subscription_status(uuid,text,uuid) is
  'Server-only audited platform-admin suspension/reactivation. Reactivation restores only an unexpired entitlement; it never creates or extends a trial/paid period.';
