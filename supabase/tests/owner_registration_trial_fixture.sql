-- Disposable PostgreSQL fixture for owner self-registration and trial provisioning.
create extension if not exists pgcrypto;
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (
  id uuid primary key,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claim.role', true), '')
$$;

create function auth.jwt() returns jsonb language sql stable as $$
  select jsonb_build_object('role', nullif(current_setting('request.jwt.claim.role', true), ''))
$$;
create table public.business_groups (
  id uuid primary key default gen_random_uuid(), name text not null
);
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  group_id uuid not null references public.business_groups(id)
);
create table public.business_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.business_groups(id),
  user_id uuid not null references auth.users(id),
  role text not null
);
create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references auth.users(id),
  role text not null,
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
  currency text,
  date_format text,
  invoice_footer text,
  receipt_message text
);
create function public.is_business_member(p_business_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(select 1 from public.business_members bm where bm.business_id=p_business_id and bm.user_id=auth.uid())
    or exists(select 1 from public.businesses b join public.business_group_members gm on gm.group_id=b.group_id
      where b.id=p_business_id and gm.user_id=auth.uid());
$$;

-- Match the authenticated read privileges used by the production membership model.
grant select on public.businesses, public.business_group_members, public.business_members to authenticated;

-- Supabase service-role boundary used by the owner invitation guard test.
create role service_role nologin bypassrls;


-- A pre-subscription legacy shop is seeded before migrations; the entitlement
-- migration must grandfather this existing row, but not later-created businesses.
insert into public.business_groups(id,name)
values ('60000000-0000-4000-8000-000000000001','Legacy Fixture Group');
insert into public.businesses(id,name,group_id)
values ('60000000-0000-4000-8000-000000000001','Legacy Fixture Shop','60000000-0000-4000-8000-000000000001');


create function public.is_business_admin(p_business_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(select 1 from public.business_members bm
    where bm.business_id=p_business_id and bm.user_id=auth.uid() and bm.role in ('admin','owner'))
    or exists(select 1 from public.businesses b join public.business_group_members gm on gm.group_id=b.group_id
      where b.id=p_business_id and gm.user_id=auth.uid() and gm.role='owner');
$$;
