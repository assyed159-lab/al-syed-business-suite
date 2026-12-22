-- Disposable PostgreSQL fixture for owner onboarding, device licensing and subscription review.
-- Synthetic users and business data only. Never run against production.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text unique,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  raw_app_meta_data jsonb not null default '{}'::jsonb
);

create function auth.uid()
returns uuid language sql stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;

create function auth.jwt()
returns jsonb language sql stable
as $function$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$function$;

create function auth.role()
returns text language sql stable
as $function$
  select coalesce(auth.jwt() ->> 'role', '');
$function$;

create table public.business_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  group_id uuid not null references public.business_groups(id),
  created_at timestamptz not null default now()
);
create table public.business_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.business_groups(id),
  user_id uuid not null references auth.users(id),
  role text not null,
  created_at timestamptz not null default now()
);
create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references auth.users(id),
  role text not null,
  created_at timestamptz not null default now(),
  unique (business_id,user_id)
);
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  name text not null,
  code text not null,
  is_default boolean not null default false,
  is_active boolean not null default true,
  unique (business_id,code)
);
create table public.business_settings (
  business_id uuid primary key references public.businesses(id),
  business_name text,
  owner_name text,
  phone text,
  address text,
  registration_notes text,
  currency text,
  date_format text,
  invoice_footer text,
  receipt_message text
);

-- Minimal operational tables exercise the entitlement trigger in this disposable fixture.
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  total numeric not null default 0
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  name text not null
);

-- Mirrors the business ownership column on the real cloud stock_transfers table.
-- This lets the device-session migration attach and exercise its row trigger.
create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id)
);

create or replace function public.test_commit_sale(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.sales(business_id,total) values (p_business_id, 123);
end;
$function$;

create function public.is_business_member(p_business_id uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select auth.uid() is not null and (
    exists(select 1 from public.business_members bm
      where bm.business_id=p_business_id and bm.user_id=auth.uid())
    or exists(
      select 1 from public.businesses b
      join public.business_group_members gm on gm.group_id=b.group_id
      where b.id=p_business_id and gm.user_id=auth.uid()
    )
  );
$function$;

create function public.is_business_admin(p_business_id uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select auth.uid() is not null and (
    exists(select 1 from public.business_members bm
      where bm.business_id=p_business_id and bm.user_id=auth.uid() and bm.role='admin')
    or exists(
      select 1 from public.businesses b
      join public.business_group_members gm on gm.group_id=b.group_id
      where b.id=p_business_id and gm.user_id=auth.uid() and gm.role in ('owner','admin')
    )
  );
$function$;


-- Stub for the service-role staff assignment RPC used by the device-session
-- wrapper in this isolated subscription fixture. The real implementation is
-- installed by the staff provisioning migration in the full integration suite.
create or replace function public.assign_branch_staff_membership(
  p_business_id uuid,
  p_branch_id uuid,
  p_user_id uuid,
  p_role text,
  p_permissions jsonb
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select jsonb_build_object('success', true);
$function$;
