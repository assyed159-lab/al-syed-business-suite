-- Disposable PostgreSQL fixture for the legacy supplier payment backup RPC.
-- Synthetic data only; never run against production.

create role anon nologin;
create role authenticated nologin;

create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid()
returns uuid
language sql stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

create table public.businesses(
  id uuid primary key,
  name text not null
);
create table public.business_members(
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references auth.users(id),
  role text not null,
  primary key(business_id,user_id)
);
create table public.supplier_payments(
  id uuid primary key,
  business_id uuid not null references public.businesses(id),
  amount numeric not null,
  payment_date date not null,
  note text
);
alter table public.supplier_payments enable row level security;
revoke all on public.supplier_payments from anon, authenticated;

create or replace function public.is_business_admin(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists(
    select 1 from public.business_members bm
    where bm.business_id=p_business_id
      and bm.user_id=auth.uid()
      and bm.role='admin'
  );
$function$;
revoke all on function public.is_business_admin(uuid) from public, anon;
grant execute on function public.is_business_admin(uuid) to authenticated;
