-- Additional shops are separate paid business licenses in the owner's existing group.
-- They receive no second free trial: they remain pending until a verified payment is approved.

alter table public.business_subscriptions
  alter column trial_started_at drop not null,
  alter column trial_ends_at drop not null;

-- Granted only by trusted server-side payment review after approval.
alter table public.business_subscriptions
  add column if not exists white_label_enabled boolean not null default false;

alter table public.business_subscriptions
  drop constraint if exists business_subscriptions_status_check,
  drop constraint if exists business_subscriptions_trial_dates_check;

alter table public.business_subscriptions
  add constraint business_subscriptions_status_check
    check (status in ('trialing','pending','active','expired','suspended','cancelled')),
  add constraint business_subscriptions_trial_dates_check
    check (
      status <> 'trialing'
      or (
        trial_started_at is not null
        and trial_ends_at is not null
        and trial_ends_at > trial_started_at
      )
    );

create table if not exists public.business_creation_requests (
  request_id uuid primary key,
  group_id uuid not null references public.business_groups(id) on delete cascade,
  requested_by uuid not null references auth.users(id),
  business_id uuid references public.businesses(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists business_creation_requests_group_created_idx
  on public.business_creation_requests(group_id, created_at desc);
alter table public.business_creation_requests enable row level security;
revoke all on public.business_creation_requests from public, anon, authenticated;

create or replace function public.create_additional_business(
  p_group_id uuid,
  p_business_name text,
  p_plan_code text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_name text;
  v_business_id uuid;
  v_request public.business_creation_requests%rowtype;
  v_subscription public.business_subscriptions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_group_id is null or p_request_id is null then
    raise exception 'Group and request identifiers are required';
  end if;
  if not exists (
    select 1 from public.business_group_members gm
    where gm.group_id = p_group_id
      and gm.user_id = auth.uid()
      and gm.role = 'owner'
  ) then
    raise exception 'Only the business group owner can add another shop';
  end if;

  v_name := left(trim(coalesce(p_business_name, '')), 120);
  if length(v_name) < 2 then
    raise exception 'Shop name must contain at least 2 characters';
  end if;
  if p_plan_code is null or p_plan_code not in ('basic','pro') then
    raise exception 'Choose a valid paid shop plan';
  end if;

  insert into public.business_creation_requests(request_id, group_id, requested_by)
  values (p_request_id, p_group_id, auth.uid())
  on conflict (request_id) do nothing;

  select * into v_request
  from public.business_creation_requests
  where request_id = p_request_id
  for update;

  if not found
     or v_request.group_id <> p_group_id
     or v_request.requested_by <> auth.uid() then
    raise exception 'Shop creation request identifier is invalid or belongs to another owner';
  end if;

  if v_request.business_id is not null then
    select * into v_subscription
    from public.business_subscriptions
    where business_id = v_request.business_id;
    select b.name into v_name
    from public.businesses b
    where b.id = v_request.business_id;
    return jsonb_build_object(
      'success', true,
      'business_id', v_request.business_id,
      'business_name', v_name,
      'status', coalesce(v_subscription.status, 'pending'),
      'plan_code', v_subscription.plan_code,
      'max_devices', v_subscription.max_devices,
      'reused', true
    );
  end if;

  -- Serialize same-name shop creation within a group to prevent concurrent duplicates.
  perform pg_advisory_xact_lock(hashtext(p_group_id::text), hashtext(lower(v_name)));

  if exists (
    select 1 from public.businesses b
    where b.group_id = p_group_id
      and lower(trim(b.name)) = lower(v_name)
  ) then
    raise exception 'A shop with this name already exists in this business group';
  end if;

  insert into public.businesses(name, group_id)
  values (v_name, p_group_id)
  returning id into v_business_id;

  -- No subscription row exists yet, so the entitlement trigger treats these
  -- initial workspace rows as provisioning. The pending subscription is added
  -- last; all later operational writes are blocked until payment approval.
  insert into public.business_members(business_id, user_id, role)
  select v_business_id, gm.user_id, 'admin'
  from public.business_group_members gm
  where gm.group_id = p_group_id
    and gm.role = 'owner'
  on conflict (business_id, user_id) do nothing;

  insert into public.branches(business_id, name, code, is_default, is_active)
  values (v_business_id, 'Main Branch', 'MAIN', true, true);

  insert into public.business_settings(
    business_id, business_name, currency, date_format, invoice_footer, receipt_message
  )
  values (
    v_business_id, v_name, 'PKR', 'DD/MM/YYYY',
    'Thank you for shopping with us.', 'Thank you for your purchase.'
  );

  insert into public.business_subscriptions(
    business_id, plan_code, status, trial_started_at, trial_ends_at, max_devices
  )
  values (v_business_id, p_plan_code, 'pending', null, null, 1);

  update public.business_creation_requests
  set business_id = v_business_id
  where request_id = p_request_id;

  return jsonb_build_object(
    'success', true,
    'business_id', v_business_id,
    'business_name', v_name,
    'status', 'pending',
    'plan_code', p_plan_code,
    'max_devices', 1,
    'reused', false
  );
end;
$function$;

revoke all on function public.create_additional_business(uuid,text,text,uuid)
  from public, anon;
grant execute on function public.create_additional_business(uuid,text,text,uuid)
  to authenticated;

-- Close the legacy unmetered RPC. New shops must use the paid group-scoped flow above.
revoke all on function public.create_business(text) from public, anon, authenticated;

comment on function public.create_additional_business(uuid,text,text,uuid) is
  'Creates a second or later shop in an existing group as a pending paid license with no free trial; an idempotency request ID prevents duplicate shops on retries.';
