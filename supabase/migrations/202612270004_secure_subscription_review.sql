-- Secure platform-side review for manually verified subscription payments.
-- The browser cannot execute this function or update subscription/payment rows.

alter table public.business_subscriptions
  add column if not exists current_period_starts_at timestamptz,
  add column if not exists current_period_ends_at timestamptz;

alter table public.business_subscriptions
  drop constraint if exists business_subscriptions_active_period_check;
alter table public.business_subscriptions
  add constraint business_subscriptions_active_period_check
  check (status <> 'active' or current_period_ends_at is not null);

create or replace function public.review_business_subscription_payment(
  p_payment_id uuid,
  p_decision text,
  p_reviewer_id uuid,
  p_admin_note text default null,
  p_verified_amount numeric default null,
  p_period_days integer default null,
  p_max_devices integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.business_subscription_payments%rowtype;
  v_subscription public.business_subscriptions%rowtype;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_note text;
begin
  -- This RPC is callable only with the service-role JWT from the trusted Edge Function.
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'Privileged server authorization required';
  end if;
  if p_reviewer_id is null or not exists (
    select 1
    from auth.users u
    where u.id = p_reviewer_id
      and coalesce(u.raw_app_meta_data->>'platform_admin', 'false') = 'true'
  ) then
    raise exception 'Trusted platform administrator required';
  end if;
  if p_payment_id is null or p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'A valid payment request and decision are required';
  end if;

  v_note := nullif(trim(coalesce(p_admin_note, '')), '');
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'Admin note must be 500 characters or fewer';
  end if;

  select * into v_payment
  from public.business_subscription_payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'Payment request not found';
  end if;
  if v_payment.status <> 'pending' then
    raise exception 'Only pending payment requests can be reviewed';
  end if;

  if p_decision = 'approved' then
    if p_verified_amount is null or round(p_verified_amount, 2) <> v_payment.amount then
      raise exception 'Verified transaction amount does not match the submitted payment amount';
    end if;
    if p_period_days is null or p_period_days < 1 or p_period_days > 3660 then
      raise exception 'Approval requires a subscription period between 1 and 3660 days';
    end if;
    if p_max_devices is null or p_max_devices < 1 or p_max_devices > 100 then
      raise exception 'Approval requires a device limit between 1 and 100';
    end if;

    select * into v_subscription
    from public.business_subscriptions
    where business_id = v_payment.business_id
    for update;

    if not found then
      raise exception 'Business subscription record not found';
    end if;

    v_period_start := greatest(now(), coalesce(v_subscription.current_period_ends_at, now()));
    v_period_end := v_period_start + make_interval(days => p_period_days);

    update public.business_subscriptions
    set plan_code = v_payment.requested_plan,
        status = 'active',
        current_period_starts_at = v_period_start,
        current_period_ends_at = v_period_end,
        max_devices = p_max_devices,
        white_label_enabled = true,
        updated_at = now()
    where business_id = v_payment.business_id;
  end if;

  update public.business_subscription_payments
  set status = p_decision,
      reviewed_by = p_reviewer_id,
      reviewed_at = now(),
      admin_note = v_note
  where id = p_payment_id;

  return jsonb_build_object(
    'success', true,
    'payment_id', p_payment_id,
    'business_id', v_payment.business_id,
    'status', p_decision,
    'period_starts_at', case when p_decision = 'approved' then v_period_start else null end,
    'period_ends_at', case when p_decision = 'approved' then v_period_end else null end
  );
end;
$function$;

revoke all on function public.review_business_subscription_payment(uuid,text,uuid,text,numeric,integer,integer)
  from public, anon, authenticated;
grant execute on function public.review_business_subscription_payment(uuid,text,uuid,text,numeric,integer,integer)
  to service_role;

-- Expired paid subscriptions must not activate additional devices.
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
    return jsonb_build_object('success', true, 'licensed', false, 'legacy', true);
  end if;

  if v_subscription.status = 'trialing'
     and (v_subscription.trial_ends_at is null or v_subscription.trial_ends_at <= now()) then
    raise exception 'Free trial expired. A paid subscription is required.';
  end if;
  if v_subscription.status = 'active'
     and (v_subscription.current_period_ends_at is null or v_subscription.current_period_ends_at <= now()) then
    raise exception 'Paid subscription expired. Renew the subscription to continue.';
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

revoke all on function public.activate_business_device(uuid,uuid,text) from public, anon;
grant execute on function public.activate_business_device(uuid,uuid,text) to authenticated;
