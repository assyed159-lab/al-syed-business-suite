-- Al Syed Business Suite: append-only customer payment ledger.
-- Apply after the business/branch foundation and branch operational RLS migrations.
-- This table records receipts and refunds against an existing sale. It does not
-- change sales.received/remaining by itself; only the future atomic RPC may do so.

create table if not exists public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid not null,
  entry_type text not null default 'receipt'
    check (entry_type in ('receipt', 'refund')),
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null
    check (payment_method in ('cash', 'jazzcash', 'easypaisa', 'bank', 'card', 'other')),
  reference text,
  note text,
  idempotency_key uuid not null,
  received_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),

  constraint sale_payments_sale_business_fk
    foreign key (business_id, sale_id)
    references public.sales(business_id, id)
    on delete restrict,

  constraint sale_payments_business_idempotency_unique
    unique (business_id, idempotency_key)
);

create index if not exists sale_payments_business_created_idx
  on public.sale_payments (business_id, created_at desc);
create index if not exists sale_payments_sale_created_idx
  on public.sale_payments (business_id, sale_id, created_at desc);

alter table public.sale_payments enable row level security;

drop policy if exists "Members can view sale payment ledger"
  on public.sale_payments;
create policy "Members can view sale payment ledger"
  on public.sale_payments
  for select
  using (public.is_business_member(business_id));

drop policy if exists "Members can add sale payment ledger entries"
  on public.sale_payments;
create policy "Members can add sale payment ledger entries"
  on public.sale_payments
  for insert
  with check (
    public.is_business_member(business_id)
    and received_by = auth.uid()
    and exists (
      select 1
      from public.sales s
      where s.id = sale_payments.sale_id
        and s.business_id = sale_payments.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'create')
    )
  );

-- Restrictive branch policies prevent the broad business-member policies above
-- from exposing another branch's customer payment records.
drop policy if exists "Branch members can view sale payment ledger"
  on public.sale_payments;
create policy "Branch members can view sale payment ledger"
  on public.sale_payments as restrictive
  for select
  using (
    exists (
      select 1
      from public.sales s
      where s.id = sale_payments.sale_id
        and s.business_id = sale_payments.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'view')
    )
  );

drop policy if exists "Branch members can add sale payment ledger entries"
  on public.sale_payments;
create policy "Branch members can add sale payment ledger entries"
  on public.sale_payments as restrictive
  for insert
  with check (
    exists (
      select 1
      from public.sales s
      where s.id = sale_payments.sale_id
        and s.business_id = sale_payments.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'create')
    )
  );

comment on table public.sale_payments is
  'Append-only receipt/refund ledger for sales. Payment totals must be updated only by an atomic server-side transaction.';
