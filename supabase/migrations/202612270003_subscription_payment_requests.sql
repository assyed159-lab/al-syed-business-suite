-- Owner/admin payment submissions for manual subscription activation.
-- Payment approval is intentionally server-side only; customers cannot mark payments paid.

create table if not exists public.business_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  requested_plan text not null check (requested_plan in ('basic','pro')),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'PKR' check (currency = 'PKR'),
  payment_method text not null check (payment_method in ('jazzcash','easypaisa','bank')),
  payment_reference text not null,
  payer_note text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  admin_note text,
  created_at timestamptz not null default now(),
  constraint business_subscription_payments_reference_length check (
    char_length(trim(payment_reference)) between 4 and 120
  ),
  constraint business_subscription_payments_note_length check (
    payer_note is null or char_length(payer_note) <= 500
  ),
  constraint business_subscription_payments_admin_note_length check (
    admin_note is null or char_length(admin_note) <= 500
  ),
  unique (business_id, payment_method, payment_reference)
);

-- A payment receipt/reference must never activate more than one shop.
-- Normalize whitespace/case so trivial formatting changes cannot bypass this guard.
create unique index if not exists business_subscription_payments_method_reference_global_uidx
  on public.business_subscription_payments (payment_method, lower(trim(payment_reference)));

create index if not exists business_subscription_payments_business_created_idx
  on public.business_subscription_payments (business_id, created_at desc);

alter table public.business_subscription_payments enable row level security;
drop policy if exists "Business members can view subscription payment requests"
  on public.business_subscription_payments;
create policy "Business members can view subscription payment requests"
  on public.business_subscription_payments
  for select to authenticated
  using (public.is_business_admin(business_id));

revoke all on public.business_subscription_payments from anon, authenticated;
grant select on public.business_subscription_payments to authenticated;

create or replace function public.submit_business_subscription_payment(
  p_business_id uuid,
  p_requested_plan text,
  p_amount numeric,
  p_payment_method text,
  p_payment_reference text,
  p_payer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_business_id is null or not public.is_business_admin(p_business_id) then
    raise exception 'Only a business owner/admin can submit a subscription payment for this shop';
  end if;

  if p_requested_plan not in ('basic','pro') then
    raise exception 'Choose a valid subscription plan';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 999999999999.99 then
    raise exception 'Enter a valid payment amount in PKR';
  end if;
  if p_payment_method not in ('jazzcash','easypaisa','bank') then
    raise exception 'Choose JazzCash, Easypaisa or Bank';
  end if;
  if char_length(trim(coalesce(p_payment_reference,''))) < 4
     or char_length(trim(coalesce(p_payment_reference,''))) > 120 then
    raise exception 'Enter a valid transaction/reference number';
  end if;
  if char_length(coalesce(p_payer_note,'')) > 500 then
    raise exception 'Payment note is too long';
  end if;

  insert into public.business_subscription_payments(
    business_id, requested_plan, amount, currency, payment_method,
    payment_reference, payer_note, submitted_by
  )
  values (
    p_business_id, p_requested_plan, p_amount, 'PKR', p_payment_method,
    trim(p_payment_reference), nullif(trim(coalesce(p_payer_note,'')),''), auth.uid()
  )
  returning id into v_payment_id;

  return jsonb_build_object('success', true, 'payment_id', v_payment_id, 'status', 'pending');
exception
  when unique_violation then
    raise exception 'This transaction reference has already been submitted on the platform for this payment method';
end;
$function$;

revoke all on function public.submit_business_subscription_payment(uuid,text,numeric,text,text,text)
  from public, anon;
grant execute on function public.submit_business_subscription_payment(uuid,text,numeric,text,text,text)
  to authenticated;

comment on table public.business_subscription_payments is
  'Manual PKR subscription payment submissions. Approval is restricted to a trusted server-side operator; business clients have read-only access.';
