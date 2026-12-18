-- Al Syed Business Suite: secure cash register request ledger
-- Apply this migration in the Supabase SQL Editor before enabling the UI.
-- Every cash movement starts as pending. Only a business admin can approve/reject it.
create table if not exists public.cash_register_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('cash_in', 'cash_out')),
  amount numeric(14,2) not null check (amount > 0),
  reason text not null check (length(trim(reason)) > 0),
  notes text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  constraint cash_register_review_state_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or
    (status in ('approved', 'rejected') and reviewed_by is not null and reviewed_at is not null)
  )
);

create index if not exists cash_register_transactions_business_created_idx
  on public.cash_register_transactions (business_id, created_at desc);
create index if not exists cash_register_transactions_business_status_idx
  on public.cash_register_transactions (business_id, status);

alter table public.cash_register_transactions enable row level security;

drop policy if exists "Members can view cash register transactions"
  on public.cash_register_transactions;
create policy "Members can view cash register transactions"
  on public.cash_register_transactions
  for select
  using (public.is_business_member(business_id));

drop policy if exists "Members can request cash movements"
  on public.cash_register_transactions;
create policy "Members can request cash movements"
  on public.cash_register_transactions
  for insert
  with check (
    public.is_business_member(business_id)
    and created_by = auth.uid()
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
  );

drop policy if exists "Admins can review cash movements"
  on public.cash_register_transactions;
create policy "Admins can review cash movements"
  on public.cash_register_transactions
  for update
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

create or replace function public.guard_cash_register_review()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.is_business_admin(old.business_id) then
    raise exception 'Only a business admin can review cash movements';
  end if;

  if old.status <> 'pending' then
    raise exception 'Only pending cash movements can be reviewed';
  end if;

  if new.id is distinct from old.id
    or new.business_id is distinct from old.business_id
    or new.transaction_type is distinct from old.transaction_type
    or new.amount is distinct from old.amount
    or new.reason is distinct from old.reason
    or new.notes is distinct from old.notes
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Cash request details cannot be changed during review';
  end if;

  if new.status not in ('approved', 'rejected') then
    raise exception 'Review must approve or reject the request';
  end if;

  if new.reviewed_by is distinct from auth.uid() then
    raise exception 'Reviewer must be the signed-in admin';
  end if;

  if new.reviewed_at is null then
    raise exception 'Review timestamp is required';
  end if;

  return new;
end;
$$;

drop trigger if exists cash_register_review_guard
  on public.cash_register_transactions;
create trigger cash_register_review_guard
before update on public.cash_register_transactions
for each row execute function public.guard_cash_register_review();

comment on table public.cash_register_transactions is
  'Cash-in and cash-out requests. Only approved rows affect the cash balance; pending and rejected rows do not.';
