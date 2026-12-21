-- Disposable PostgreSQL fixture for the cloud stock transfer migration.
-- This schema is intentionally minimal and contains no production data.

create role anon nologin;
create role authenticated nologin;

create schema auth;
create function auth.uid()
returns uuid
language sql
stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;

-- Model the legacy deployed RPC overload so the hardening migration must remove it.
create function public.adjust_inventory_stock(
  target_business_id uuid,
  target_branch_id uuid,
  target_product_id uuid,
  target_new_quantity numeric,
  target_reason text,
  target_movement_type text,
  target_idempotency_key uuid
)
returns jsonb
language sql
as $function$
  select jsonb_build_object('legacy_overload', true);
$function$;

create table public.businesses (
  id uuid primary key
);

create table public.branches (
  id uuid not null,
  business_id uuid not null references public.businesses(id),
  name text not null,
  is_active boolean not null default true,
  constraint branches_id_business_id_key unique (id, business_id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null,
  category_id uuid,
  name text not null,
  code text,
  barcode text,
  sku text,
  purchase_price numeric(14,2) not null default 0,
  sale_price numeric(14,2) not null default 0,
  quantity numeric(14,3) not null default 0 check (quantity >= 0),
  minimum_stock integer not null default 5,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_business_id_id_key unique (business_id, id),
  constraint products_branch_business_fk foreign key (branch_id, business_id)
    references public.branches(id, business_id)
);

create unique index products_business_code_unique
  on public.products (business_id, code)
  where code is not null and code <> '';
create unique index products_business_barcode_unique
  on public.products (business_id, lower(barcode))
  where barcode is not null and btrim(barcode) <> '';
create unique index products_business_sku_unique
  on public.products (business_id, lower(sku))
  where sku is not null and btrim(sku) <> '';

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  branch_id uuid not null,
  product_id uuid,
  product_name text not null,
  product_code text,
  movement_type text not null check (movement_type in ('addition','adjustment','system')),
  previous_quantity numeric(14,3) not null check (previous_quantity >= 0),
  quantity_change numeric(14,3) not null,
  new_quantity numeric(14,3) not null check (new_quantity >= 0),
  reason text not null check (length(btrim(reason)) > 0),
  idempotency_key uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint stock_movements_quantity_math check (new_quantity = previous_quantity + quantity_change),
  constraint stock_movements_business_idempotency_unique unique (business_id, idempotency_key)
);

create table public.business_admins (
  business_id uuid not null references public.businesses(id),
  user_id uuid not null,
  primary key (business_id, user_id)
);

create function public.is_business_admin(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1 from public.business_admins a
      where a.business_id = p_business_id and a.user_id = auth.uid()
    );
$function$;

-- Minimal branch permission helper for exercising the guarded manual stock RPC.
create function public.has_branch_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_permission text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.is_business_admin(p_business_id)
    and exists (
      select 1 from public.branches b
      where b.id=p_branch_id and b.business_id=p_business_id and b.is_active
    );
$function$;
