-- Disposable PostgreSQL fixture for business settings RLS/upsert integration tests.
-- Synthetic data only; never run against production.

create role anon nologin;
create role authenticated nologin;

create schema auth;
create table auth.users (id uuid primary key);

create function auth.uid()
returns uuid
language sql stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;

grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

create table public.businesses (
  id uuid primary key,
  name text not null
);

create table public.business_members (
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('admin','staff')),
  primary key (business_id,user_id)
);
alter table public.business_members enable row level security;
revoke all on public.business_members from anon, authenticated;

create table public.business_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  business_name text not null,
  phone text,
  address text,
  currency text not null default 'PKR',
  date_format text not null default 'DD/MM/YYYY',
  invoice_footer text,
  receipt_message text,
  updated_at timestamptz not null default now()
);
alter table public.business_settings enable row level security;

create or replace function public.is_business_member(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.business_members bm
    where bm.business_id = p_business_id and bm.user_id = auth.uid()
  );
$function$;

create or replace function public.is_business_admin(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.business_members bm
    where bm.business_id = p_business_id
      and bm.user_id = auth.uid()
      and bm.role = 'admin'
  );
$function$;

revoke all on function public.is_business_member(uuid) from public, anon;
revoke all on function public.is_business_admin(uuid) from public, anon;
grant execute on function public.is_business_member(uuid) to authenticated;
grant execute on function public.is_business_admin(uuid) to authenticated;

create policy "Business members can view settings"
  on public.business_settings for select to authenticated
  using (public.is_business_member(business_id));

create policy "Business admins can manage settings"
  on public.business_settings for all to authenticated
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

grant select, insert, update, delete on public.business_settings to authenticated;
