-- Al Syed Business Suite: allocate supplier payment events to purchase invoices.
-- Requires branch foundation, supplier_payment_events migration, and branch RLS.
-- This migration creates the allocation structure only; it does not post balances.

create unique index if not exists supplier_payment_events_business_id_unique
  on public.supplier_payment_events (business_id, id);

create table if not exists public.supplier_payment_allocations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null,
  supplier_id uuid not null,
  payment_event_id uuid not null,
  purchase_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now(),

  constraint supplier_payment_allocations_branch_fk
    foreign key (branch_id, business_id)
    references public.branches(id, business_id)
    on delete restrict,

  constraint supplier_payment_allocations_event_fk
    foreign key (business_id, payment_event_id)
    references public.supplier_payment_events(business_id, id)
    on delete restrict,

  constraint supplier_payment_allocations_purchase_fk
    foreign key (business_id, purchase_id)
    references public.purchases(business_id, id)
    on delete restrict,

  constraint supplier_payment_allocations_event_purchase_unique
    unique (business_id, payment_event_id, purchase_id)
);

create index if not exists supplier_payment_allocations_purchase_idx
  on public.supplier_payment_allocations (business_id, purchase_id);
create index if not exists supplier_payment_allocations_supplier_idx
  on public.supplier_payment_allocations (business_id, supplier_id, created_at desc);

alter table public.supplier_payment_allocations enable row level security;

drop policy if exists "Members can view supplier payment allocations"
  on public.supplier_payment_allocations;
create policy "Members can view supplier payment allocations"
  on public.supplier_payment_allocations
  for select
  using (public.is_business_member(business_id));

drop policy if exists "Members can add supplier payment allocations"
  on public.supplier_payment_allocations;
create policy "Members can add supplier payment allocations"
  on public.supplier_payment_allocations
  for insert
  with check (
    public.is_business_member(business_id)
    and exists (
      select 1
      from public.supplier_payment_events e
      join public.purchases p
        on p.business_id = e.business_id
       and p.id = supplier_payment_allocations.purchase_id
      where e.business_id = supplier_payment_allocations.business_id
        and e.id = supplier_payment_allocations.payment_event_id
        and e.branch_id = supplier_payment_allocations.branch_id
        and e.supplier_id = supplier_payment_allocations.supplier_id
        and p.branch_id = supplier_payment_allocations.branch_id
        and p.supplier_id = supplier_payment_allocations.supplier_id
        and public.has_branch_access(
          supplier_payment_allocations.business_id,
          supplier_payment_allocations.branch_id,
          'create'
        )
    )
  );

drop policy if exists "Branch members can view supplier payment allocations"
  on public.supplier_payment_allocations;
create policy "Branch members can view supplier payment allocations"
  on public.supplier_payment_allocations as restrictive
  for select
  using (
    public.has_branch_access(business_id, branch_id, 'view')
  );

drop policy if exists "Branch members can add supplier payment allocations"
  on public.supplier_payment_allocations;
create policy "Branch members can add supplier payment allocations"
  on public.supplier_payment_allocations as restrictive
  for insert
  with check (
    public.has_branch_access(business_id, branch_id, 'create')
  );

comment on table public.supplier_payment_allocations is
  'Maps supplier payment events to one or more purchase invoices. Allocation totals and purchase paid/remaining balances must be updated atomically by a server-side RPC.';
