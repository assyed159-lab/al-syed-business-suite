-- Al Syed Business Suite: branch foundation
-- Adds branch ownership and backfills all existing records into one default branch.
-- Existing business-level RLS remains in force. Branch-aware application filters
-- and branch-level authorization must be deployed before treating branches as isolated.

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  code text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint branches_id_business_unique unique (id, business_id)
);

create unique index if not exists branches_one_default_per_business
  on public.branches (business_id) where is_default = true;
create unique index if not exists branches_business_code_unique
  on public.branches (business_id, lower(code)) where code is not null;
create index if not exists branches_business_active_idx
  on public.branches (business_id, is_active);

alter table public.branches enable row level security;

drop policy if exists "Members can view business branches" on public.branches;
create policy "Members can view business branches"
  on public.branches for select
  using (public.is_business_member(business_id));

drop policy if exists "Admins can create business branches" on public.branches;
create policy "Admins can create business branches"
  on public.branches for insert
  with check (public.is_business_admin(business_id));

drop policy if exists "Admins can update business branches" on public.branches;
create policy "Admins can update business branches"
  on public.branches for update
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

drop policy if exists "Admins can delete business branches" on public.branches;
create policy "Admins can delete business branches"
  on public.branches for delete
  using (public.is_business_admin(business_id));

-- Create exactly one default branch for every existing business that has none.
insert into public.branches (business_id, name, code, is_default)
select b.id, coalesce(nullif(trim(b.name), ''), 'Main Branch'), 'MAIN', true
from public.businesses b
where not exists (
  select 1 from public.branches br
  where br.business_id = b.id and br.is_default = true
)
on conflict do nothing;

-- Add branch ownership to business-level operational records.
alter table public.products add column if not exists branch_id uuid;
alter table public.sales add column if not exists branch_id uuid;
alter table public.purchases add column if not exists branch_id uuid;
alter table public.customers add column if not exists branch_id uuid;
alter table public.expenses add column if not exists branch_id uuid;
alter table public.suppliers add column if not exists branch_id uuid;
alter table public.cash_register_transactions add column if not exists branch_id uuid;

-- Existing records are assigned to their business's default branch.
update public.products p set branch_id = br.id
from public.branches br
where p.business_id = br.business_id and br.is_default = true
  and p.branch_id is null;
update public.sales s set branch_id = br.id
from public.branches br
where s.business_id = br.business_id and br.is_default = true
  and s.branch_id is null;
update public.purchases p set branch_id = br.id
from public.branches br
where p.business_id = br.business_id and br.is_default = true
  and p.branch_id is null;
update public.customers c set branch_id = br.id
from public.branches br
where c.business_id = br.business_id and br.is_default = true
  and c.branch_id is null;
update public.expenses e set branch_id = br.id
from public.branches br
where e.business_id = br.business_id and br.is_default = true
  and e.branch_id is null;
update public.suppliers s set branch_id = br.id
from public.branches br
where s.business_id = br.business_id and br.is_default = true
  and s.branch_id is null;
update public.cash_register_transactions c set branch_id = br.id
from public.branches br
where c.business_id = br.business_id and br.is_default = true
  and c.branch_id is null;

-- Composite foreign keys ensure a record cannot point to another business's branch.
alter table public.products
  add constraint products_branch_business_fk
  foreign key (branch_id, business_id) references public.branches(id, business_id);
alter table public.sales
  add constraint sales_branch_business_fk
  foreign key (branch_id, business_id) references public.branches(id, business_id);
alter table public.purchases
  add constraint purchases_branch_business_fk
  foreign key (branch_id, business_id) references public.branches(id, business_id);
alter table public.customers
  add constraint customers_branch_business_fk
  foreign key (branch_id, business_id) references public.branches(id, business_id);
alter table public.expenses
  add constraint expenses_branch_business_fk
  foreign key (branch_id, business_id) references public.branches(id, business_id);
alter table public.suppliers
  add constraint suppliers_branch_business_fk
  foreign key (branch_id, business_id) references public.branches(id, business_id);
alter table public.cash_register_transactions
  add constraint cash_register_branch_business_fk
  foreign key (branch_id, business_id) references public.branches(id, business_id);

create index if not exists products_branch_idx on public.products (business_id, branch_id);
create index if not exists sales_branch_created_idx on public.sales (business_id, branch_id, created_at desc);
create index if not exists purchases_branch_created_idx on public.purchases (business_id, branch_id, created_at desc);
create index if not exists customers_branch_idx on public.customers (business_id, branch_id);
create index if not exists expenses_branch_date_idx on public.expenses (business_id, branch_id, expense_date);
create index if not exists suppliers_branch_idx on public.suppliers (business_id, branch_id);
create index if not exists cash_register_branch_created_idx
  on public.cash_register_transactions (business_id, branch_id, created_at desc);

comment on table public.branches is
  'Branch master records. Operational data is assigned to a default branch by migration; app-level branch selection and branch-scoped RLS are a subsequent deployment step.';
