-- Disposable PostgreSQL fixture for Al Syed POS and purchase transaction RPCs.
-- Contains synthetic data only; never run against the production database.

create role anon nologin;
create role authenticated nologin;
do $roles$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end;
$roles$;

create schema auth;
create function auth.uid()
returns uuid
language sql
stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;

create table public.businesses (
  id uuid primary key
);

create table public.branches (
  id uuid primary key,
  business_id uuid not null references public.businesses(id),
  name text not null,
  is_active boolean not null default true
);

create table public.test_branch_permissions (
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  user_id uuid not null,
  can_create boolean not null default false,
  primary key (business_id, branch_id, user_id)
);

create function public.has_branch_access(p_business_id uuid, p_branch_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1 from public.test_branch_permissions p
      where p.business_id = p_business_id
        and p.branch_id = p_branch_id
        and p.user_id = auth.uid()
        and (p_action <> 'create' or p.can_create)
    );
$function$;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid,
  name text not null,
  phone text,
  address text,
  membership text default 'Basic',
  notes text,
  idempotency_key uuid
);

create unique index customers_business_idempotency_unique
  on public.customers(business_id,idempotency_key)
  where idempotency_key is not null;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  name text not null,
  phone text,
  address text
);

create table public.products (
  id uuid primary key,
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  name text not null,
  code text,
  sale_price numeric(14,2) not null default 0,
  purchase_price numeric(14,2) not null default 0,
  quantity numeric(14,3) not null default 0 check (quantity >= 0),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  customer_id uuid,
  invoice_number text not null,
  customer_name text,
  subtotal numeric(14,2) not null,
  discount numeric(14,2) not null,
  total numeric(14,2) not null,
  received numeric(14,2) not null,
  remaining numeric(14,2) not null,
  change_amount numeric(14,2) not null,
  cost numeric(14,2) not null,
  profit numeric(14,2) not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (business_id, invoice_number)
);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  sale_id uuid not null references public.sales(id),
  product_id uuid not null references public.products(id),
  product_name text not null,
  product_code text,
  quantity numeric(14,3) not null,
  unit_price numeric(14,2) not null,
  purchase_price numeric(14,2) not null,
  discount numeric(14,2) not null,
  line_total numeric(14,2) not null,
  line_cost numeric(14,2) not null,
  line_profit numeric(14,2) not null
);

create table public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  sale_id uuid not null references public.sales(id),
  entry_type text not null,
  amount numeric(14,2) not null,
  payment_method text not null,
  reference text,
  note text,
  idempotency_key uuid not null,
  received_by uuid not null,
  unique (business_id, idempotency_key)
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  supplier_id uuid not null references public.suppliers(id),
  supplier_name text not null,
  supplier_phone text,
  supplier_address text,
  invoice_number text,
  purchase_date date not null,
  total numeric(14,2) not null,
  paid numeric(14,2) not null,
  remaining numeric(14,2) not null,
  notes text,
  created_at timestamptz not null default now()
);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  purchase_id uuid not null references public.purchases(id),
  product_id uuid not null references public.products(id),
  product_name text not null,
  product_code text,
  quantity numeric(14,3) not null,
  purchase_price numeric(14,2) not null,
  line_total numeric(14,2) not null
);

create table public.supplier_payment_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  supplier_id uuid not null references public.suppliers(id),
  supplier_name text not null,
  amount numeric(14,2) not null,
  payment_method text not null,
  payment_date date not null,
  reference text,
  note text,
  idempotency_key uuid not null,
  paid_by uuid not null,
  unique (business_id, idempotency_key)
);

create table public.supplier_payment_allocations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  supplier_id uuid not null references public.suppliers(id),
  payment_event_id uuid not null references public.supplier_payment_events(id),
  purchase_id uuid not null references public.purchases(id),
  amount numeric(14,2) not null
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  category text not null,
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  expense_date date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.cash_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  entry_type text not null,
  direction text not null,
  amount numeric(14,2) not null,
  payment_method text not null,
  source_table text not null,
  source_id uuid not null,
  source_event_id uuid,
  idempotency_key uuid not null,
  created_by uuid not null,
  reference text,
  party_label text,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  unique (business_id, idempotency_key)
);

create table public.business_transaction_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  operation text not null,
  idempotency_key uuid not null,
  request_payload jsonb not null,
  created_by uuid not null,
  result jsonb,
  completed_at timestamptz,
  unique (business_id, operation, idempotency_key)
);


-- Auth and admin helpers required by the voucher/loyalty POS migration.
create table auth.users (
  id uuid primary key
);

alter table public.branches
  add constraint branches_id_business_unique unique (id,business_id);

alter table public.sales
  add column sale_date date not null default current_date;

create table public.test_business_admins (
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references auth.users(id),
  primary key (business_id,user_id)
);

create or replace function public.is_business_admin(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.test_business_admins a
    where a.business_id=p_business_id and a.user_id=auth.uid()
  );
$function$;
