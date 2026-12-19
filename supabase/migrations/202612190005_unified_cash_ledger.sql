-- Al Syed Business Suite: authoritative append-only cash/account ledger.
-- Requires migrations 202612180001 through 202612180004.
-- This creates the ledger only. Posting must be done by vetted SECURITY DEFINER RPCs;
-- do not write ledger rows directly from the browser.

create table if not exists public.cash_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null,
  entry_type text not null check (entry_type in (
    'sale_receipt',
    'customer_collection',
    'customer_refund',
    'purchase_payment',
    'supplier_payment',
    'approved_cash_in',
    'approved_cash_out',
    'opening_balance',
    'closing_adjustment',
    'reversal'
  )),
  direction text not null check (direction in ('in', 'out')),
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (length(trim(payment_method)) > 0),
  source_table text not null check (length(trim(source_table)) > 0),
  source_id uuid not null,
  source_event_id uuid,
  idempotency_key uuid not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  reference text,
  party_label text,
  metadata jsonb not null default '{}'::jsonb,
  reverses_entry_id uuid,

  constraint cash_ledger_branch_business_fk
    foreign key (branch_id, business_id)
    references public.branches(id, business_id)
    on delete restrict,
  constraint cash_ledger_business_id_id_unique
    unique (business_id, id),
  constraint cash_ledger_business_idempotency_unique
    unique (business_id, idempotency_key),
  constraint cash_ledger_reversal_fk
    foreign key (business_id, reverses_entry_id)
    references public.cash_ledger_entries(business_id, id)
    on delete restrict,
  constraint cash_ledger_reversal_shape_check
    check (
      (entry_type = 'reversal' and reverses_entry_id is not null)
      or
      (entry_type <> 'reversal' and reverses_entry_id is null)
    )
);

create index if not exists cash_ledger_branch_occurred_idx
  on public.cash_ledger_entries (business_id, branch_id, occurred_at desc);
create index if not exists cash_ledger_source_idx
  on public.cash_ledger_entries (business_id, source_table, source_id);
create index if not exists cash_ledger_method_occurred_idx
  on public.cash_ledger_entries (business_id, branch_id, payment_method, occurred_at desc);

alter table public.cash_ledger_entries enable row level security;

drop policy if exists "Members can view cash ledger entries"
  on public.cash_ledger_entries;
create policy "Members can view cash ledger entries"
  on public.cash_ledger_entries
  for select
  using (public.is_business_member(business_id));

drop policy if exists "Branch members can view cash ledger entries"
  on public.cash_ledger_entries;
create policy "Branch members can view cash ledger entries"
  on public.cash_ledger_entries as restrictive
  for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

-- Browser clients must not post, alter, or delete financial ledger entries.
revoke insert, update, delete on public.cash_ledger_entries from anon, authenticated;

comment on table public.cash_ledger_entries is
  'Authoritative append-only financial movement ledger. Post only through atomic, audited server-side RPCs; corrections use reversal entries.';
