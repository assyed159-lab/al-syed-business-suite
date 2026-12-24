-- Make online payment review and its immutable platform audit record atomic.
-- Runs after platform_admin_audit_logs is created by the dual-shop migration.
-- If audit insertion fails, payment and entitlement changes roll back together.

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
  v_existing_audit public.platform_admin_audit_logs%rowtype;
  v_audit_action text;
  v_audit_details jsonb;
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
        updated_at = now()
    where business_id = v_payment.business_id;
  end if;

  update public.business_subscription_payments
  set status = p_decision,
      reviewed_by = p_reviewer_id,
      reviewed_at = now(),
      admin_note = v_note
  where id = p_payment_id;

  -- Persist the privileged decision in the same transaction as payment review
  -- and subscription activation. Audit failure rolls back entitlement changes too.
  v_audit_action := case when p_decision = 'approved'
    then 'online_payment_approved' else 'online_payment_rejected' end;
  v_audit_details := jsonb_build_object(
    'payment_id', p_payment_id,
    'decision', p_decision,
    'requested_plan', v_payment.requested_plan,
    'amount', v_payment.amount,
    'verified_amount', case when p_decision = 'approved' then p_verified_amount else null end,
    'period_days', case when p_decision = 'approved' then p_period_days else null end,
    'max_devices', case when p_decision = 'approved' then p_max_devices else null end,
    'admin_note', v_note
  );

  select * into v_existing_audit
  from public.platform_admin_audit_logs
  where request_id = p_payment_id
  for update;

  if found then
    if v_existing_audit.actor_user_id is distinct from p_reviewer_id
       or v_existing_audit.action is distinct from v_audit_action
       or v_existing_audit.target_business_id is distinct from v_payment.business_id
       or v_existing_audit.details->>'payment_id' is distinct from p_payment_id::text then
      raise exception 'Payment review request ID is already attached to different audit evidence';
    end if;
  else
    insert into public.platform_admin_audit_logs(
      request_id, actor_user_id, action, target_business_id, details
    ) values (
      p_payment_id, p_reviewer_id, v_audit_action, v_payment.business_id, v_audit_details
    );
  end if;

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
