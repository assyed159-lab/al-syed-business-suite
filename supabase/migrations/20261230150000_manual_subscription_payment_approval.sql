-- Audited manual cash/digital subscription approval by a trusted platform administrator.
-- Additive candidate only; do not apply to production without owner approval.
alter table public.business_subscriptions
  add column if not exists current_period_starts_at timestamptz,
  add column if not exists current_period_ends_at timestamptz;
-- The service-role Edge Function reads the period after the atomic approval RPC.
grant select on public.business_subscriptions to service_role;

create table if not exists public.business_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  business_id uuid not null references public.business_subscriptions(business_id) on delete cascade,
  plan_code text not null check (plan_code in ('basic','pro')),
  amount_pkr numeric(12,2) not null check (amount_pkr > 0),
  payment_method text not null check (payment_method in ('cash','jazzcash','easypaisa','bank_transfer')),
  payment_reference text,
  duration_days integer not null check (duration_days between 1 and 3650),
  period_starts_at timestamptz not null,
  period_ends_at timestamptz not null,
  status text not null default 'approved' check (status = 'approved'),
  approved_by uuid not null references auth.users(id),
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint business_subscription_payments_period_check check (period_ends_at > period_starts_at),
  constraint business_subscription_payments_reference_check check (
    payment_method = 'cash' or length(pg_catalog.btrim(coalesce(payment_reference,''))) between 3 and 160
  )
);

create index if not exists business_subscription_payments_business_created_idx
  on public.business_subscription_payments (business_id, created_at desc);

-- One provider receipt/reference can activate only one shop platform-wide.
-- Reference identity is normalized by method; identical text under another method is separate.
create unique index if not exists business_subscription_payments_method_reference_global_uidx
  on public.business_subscription_payments (payment_method, lower(trim(payment_reference)))
  where payment_reference is not null
    and payment_method in ('jazzcash', 'easypaisa', 'bank_transfer');

alter table public.business_subscription_payments enable row level security;
drop policy if exists "Business owners and admins can view subscription payments" on public.business_subscription_payments;
create policy "Business owners and admins can view subscription payments"
  on public.business_subscription_payments for select using (
    exists (
      select 1 from public.business_members bm
      where bm.business_id = business_subscription_payments.business_id
        and bm.user_id = (select auth.uid())
        and bm.role in ('admin','owner')
    )
    or exists (
      select 1 from public.businesses b
      join public.business_group_members gm on gm.group_id = b.group_id
      where b.id = business_subscription_payments.business_id
        and gm.user_id = (select auth.uid())
        and gm.role = 'owner'
    )
  );
revoke all on public.business_subscription_payments from public, anon;
revoke insert, update, delete on public.business_subscription_payments from authenticated;
grant select on public.business_subscription_payments to authenticated;
grant all on public.business_subscription_payments to service_role;

create or replace function public.approve_platform_subscription_payment(
  p_request_id uuid,
  p_business_id uuid,
  p_plan_code text,
  p_amount_pkr numeric,
  p_payment_method text,
  p_payment_reference text,
  p_duration_days integer,
  p_admin_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscription public.business_subscriptions%rowtype;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_payment_id uuid;
  v_existing public.business_subscription_payments%rowtype;
  v_business_lock bigint;
  v_request_lock bigint;
begin
  if p_request_id is null or p_business_id is null or p_admin_user_id is null then
    raise exception 'Business and approving administrator are required' using errcode = '22023';
  end if;
  if p_plan_code not in ('basic','pro')
     or p_amount_pkr is null or p_amount_pkr <= 0 or p_amount_pkr > 100000000
     or p_payment_method not in ('cash','jazzcash','easypaisa','bank_transfer')
     or p_duration_days not between 1 and 3650
     or (p_payment_method <> 'cash' and length(pg_catalog.btrim(coalesce(p_payment_reference,''))) not between 3 and 160)
     or length(coalesce(p_payment_reference,'')) > 160 then
    raise exception 'Subscription payment details are invalid' using errcode = '22023';
  end if;

  v_business_lock := pg_catalog.hashtextextended('subscription-payment-business:' || p_business_id::text, 0);
  v_request_lock := pg_catalog.hashtextextended('subscription-payment-request:' || p_request_id::text, 0);
  if v_business_lock <= v_request_lock then
    perform pg_catalog.pg_advisory_xact_lock(v_business_lock);
    perform pg_catalog.pg_advisory_xact_lock(v_request_lock);
  else
    perform pg_catalog.pg_advisory_xact_lock(v_request_lock);
    perform pg_catalog.pg_advisory_xact_lock(v_business_lock);
  end if;

  select * into v_existing from public.business_subscription_payments
  where request_id = p_request_id;
  if found then
    if v_existing.business_id <> p_business_id
       or v_existing.plan_code <> p_plan_code
       or v_existing.amount_pkr <> p_amount_pkr
       or v_existing.payment_method <> p_payment_method
       or coalesce(v_existing.payment_reference,'') <> coalesce(nullif(pg_catalog.btrim(coalesce(p_payment_reference,'')),''),'')
       or v_existing.duration_days <> p_duration_days
       or v_existing.approved_by <> p_admin_user_id then
      raise exception 'Idempotency key was already used with different payment details' using errcode = '22023';
    end if;
    return v_existing.id;
  end if;

  select * into v_subscription
  from public.business_subscriptions
  where business_id = p_business_id
  for update;
  if not found then
    -- Legacy businesses predate the subscription table. Create an expired baseline
    -- rather than granting a fresh trial, then let this verified payment activate it.
    insert into public.business_subscriptions (
      business_id, plan_code, status, trial_started_at, trial_ends_at, max_devices
    ) values (
      p_business_id, 'trial', 'expired',
      pg_catalog.now() - interval '14 days', pg_catalog.now(), 1
    ) returning * into v_subscription;
  end if;

  -- Preserve any remaining paid time even while the shop is suspended.
  -- A payment must never silently lift a platform-admin suspension.
  v_period_start := case
    when v_subscription.current_period_ends_at > pg_catalog.now()
      then v_subscription.current_period_ends_at
    else pg_catalog.now()
  end;
  v_period_end := v_period_start + (p_duration_days * interval '1 day');

  insert into public.business_subscription_payments (
    request_id, business_id, plan_code, amount_pkr, payment_method, payment_reference,
    duration_days, period_starts_at, period_ends_at, status, approved_by
  ) values (
    p_request_id, p_business_id, p_plan_code, p_amount_pkr, p_payment_method,
    nullif(pg_catalog.btrim(coalesce(p_payment_reference,'')), ''),
    p_duration_days, v_period_start, v_period_end, 'approved', p_admin_user_id
  ) returning id into v_payment_id;

  update public.business_subscriptions
  set plan_code = p_plan_code,
      status = case when status = 'suspended' then 'suspended' else 'active' end,
      current_period_starts_at = v_period_start,
      current_period_ends_at = v_period_end,
      updated_at = pg_catalog.now()
  where business_id = p_business_id;

  return v_payment_id;
end;
$function$;

revoke all on function public.approve_platform_subscription_payment(uuid,uuid,text,numeric,text,text,integer,uuid)
  from public, anon, authenticated;
grant execute on function public.approve_platform_subscription_payment(uuid,uuid,text,numeric,text,text,integer,uuid)
  to service_role;

comment on function public.approve_platform_subscription_payment(uuid,uuid,text,numeric,text,text,integer,uuid) is
  'Idempotently records an approved manual payment and activates/extends a business subscription; executable only by the server-side service role after trusted platform-admin verification.';
