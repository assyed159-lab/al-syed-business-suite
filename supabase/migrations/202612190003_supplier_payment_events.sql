-- Al Syed Business Suite: append-only supplier payment event ledger.
-- Requires branch foundation (202612180002), branch staff access (003),
-- and branch operational RLS (004). This does not alter legacy supplier_payments.

create table if not exists public.supplier_payment_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null,
  supplier_id uuid not null,
  supplier_name text not null,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null
    check (payment_method in ('cash', 'jazzcash', 'easypaisa', 'bank', 'card', 'other')),
  payment_date date not null default current_date,
  reference text,
  note text,
  idempotency_key uuid not null,
  paid_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),

  constraint supplier_payment_events_branch_business_fk
    foreign key (branch_id, business_id)
    references public.branches(id, business_id)
    on delete restrict,

  constraint supplier_payment_events_supplier_branch_fk
    foreign key (business_id, supplier_id)
    references public.suppliers(business_id, id)
    on delete restrict,

  constraint supplier_payment_events_business_idempotency_unique
    unique (business_id, idempotency_key)
);

create index if not exists supplier_payment_events_branch_date_idx
  on public.supplier_payment_events (business_id, branch_id, payment_date desc);
create index if not exists supplier_payment_events_supplier_date_idx
  on public.supplier_payment_events (business_id, supplier_id, payment_date desc);

alter table public.supplier_payment_events enable row level security;

drop policy if exists "Members can view supplier payment events"
  on public.supplier_payment_events;
create policy "Members can view supplier payment events"
  on public.supplier_payment_events
  for select
  using (public.is_business_member(business_id));

drop policy if exists "Members can add supplier payment events"
  on public.supplier_payment_events;
create policy "Members can add supplier payment events"
  on public.supplier_payment_events
  for insert
  with check (
    public.is_business_member(business_id)
    and paid_by = auth.uid()
    and exists (
      select 1 from public.suppliers s
      where s.id = supplier_payment_events.supplier_id
        and s.business_id = supplier_payment_events.business_id
        and s.branch_id = supplier_payment_events.branch_id
    )
    and public.has_branch_access(business_id, branch_id, 'create')
  );

drop policy if exists "Branch members can view supplier payment events"
  on public.supplier_payment_events;
create policy "Branch members can view supplier payment events"
  on public.supplier_payment_events as restrictive
  for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Branch members can add supplier payment events"
  on public.supplier_payment_events;
create policy "Branch members can add supplier payment events"
  on public.supplier_payment_events as restrictive
  for insert
  with check (public.has_branch_access(business_id, branch_id, 'create'));

comment on table public.supplier_payment_events is
  'Append-only supplier payment events scoped to a branch. Use atomic server-side RPCs to post payments and update any balances.';
