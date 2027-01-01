-- Unified disposable baseline for sequential application of all 15 candidate migrations.
-- Start with the canonical POS/permissions fixture; this wrapper adds the owner,
-- subscription, Auth and device prerequisites so every candidate is applied to
-- one PostgreSQL database in migration order. Never connects to production.
\ir offline_pos_full_rpc_fixture.sql

create extension if not exists pgcrypto;

create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Platform-admin authorization helpers provided by Supabase Auth.
create or replace function auth.jwt()
returns jsonb language sql stable
as $auth$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb,
    jsonb_build_object('role', nullif(current_setting('request.jwt.claim.role', true), '')),
    '{}'::jsonb
  )
$auth$;
insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
values ('40000000-0000-4000-8000-000000000002','fixture.staff@example.com','{}',now());

create table public.business_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
alter table public.businesses alter column id set default gen_random_uuid();
alter table public.branches alter column id set default gen_random_uuid();
alter table public.businesses
  add column name text,
  add column group_id uuid references public.business_groups(id);
alter table public.branches
  add column name text,
  add column code text,
  add column is_default boolean not null default false;
alter table public.business_settings
  add column business_name text,
  add column currency text,
  add column date_format text,
  add column invoice_footer text,
  add column receipt_message text;

create table public.business_group_members (
  group_id uuid not null references public.business_groups(id),
  user_id uuid not null references auth.users(id),
  role text not null,
  primary key (group_id,user_id)
);
create table public.business_members (
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references auth.users(id),
  role text not null,
  unique (business_id,user_id)
);

-- Match the production authenticated membership-read grants required by the
-- subscription SELECT policy's membership predicates.
grant select on public.businesses, public.business_group_members, public.business_members to authenticated;
grant select on public.businesses, public.business_group_members, public.business_members to service_role;
-- Supabase service_role bypasses RLS; mirror that managed-role property in this disposable DB.
alter role service_role bypassrls;

create or replace function public.is_business_member(p_business_id uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select auth.uid() is not null and (
    exists (select 1 from public.business_members bm
      where bm.business_id=p_business_id and bm.user_id=auth.uid())
    or exists (select 1 from public.businesses b
      join public.business_group_members gm on gm.group_id=b.group_id
      where b.id=p_business_id and gm.user_id=auth.uid())
    or exists (select 1 from public.business_admins a
      where a.business_id=p_business_id and a.user_id=auth.uid())
  );
$function$;

create or replace function public.is_business_admin(p_business_id uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select auth.uid() is not null and (
    exists (select 1 from public.business_admins a
      where a.business_id=p_business_id and a.user_id=auth.uid())
    or exists (select 1 from public.business_members bm
      where bm.business_id=p_business_id and bm.user_id=auth.uid() and bm.role in ('admin','owner'))
    or exists (select 1 from public.businesses b
      join public.business_group_members gm on gm.group_id=b.group_id
      where b.id=p_business_id and gm.user_id=auth.uid() and gm.role='owner')
  );
$function$;

-- Legacy RPC stubs let the ACL migration prove that both historical client
-- provisioning entry points are removed from anon/authenticated.
create function public.create_business(text) returns uuid
language sql security definer set search_path='' as $function$
  select gen_random_uuid()
$function$;
create function public.create_business_group(text) returns uuid
language sql security definer set search_path='' as $function$
  select gen_random_uuid()
$function$;

-- One pre-subscription shop models a production business that must be grandfathered.
insert into public.business_groups(id,name)
values ('60000000-0000-4000-8000-000000000001','Legacy Fixture Group');
insert into public.businesses(id,name,group_id)
values ('60000000-0000-4000-8000-000000000001','Legacy Fixture Shop','60000000-0000-4000-8000-000000000001');

-- Partial staff permissions fixture consumed by the final default-deny migration test.
insert into public.businesses(id,name,group_id)
values ('10000000-0000-4000-8000-000000000099','Partial Permission Fixture','60000000-0000-4000-8000-000000000001');
insert into public.branches(id,business_id,name,code,is_active)
values (
  '20000000-0000-4000-8000-000000000099',
  '10000000-0000-4000-8000-000000000099',
  'Partial Permission Fixture','PARTIAL',true
);
insert into public.branch_memberships(business_id,branch_id,user_id,role,permissions)
values (
  '10000000-0000-4000-8000-000000000099',
  '20000000-0000-4000-8000-000000000099',
  '40000000-0000-4000-8000-000000000099',
  'staff',
  '{"view":true,"create":true,"edit":true,"inventory":{"adjust_stock":true},"sales":{"discount":false}}'::jsonb
);
