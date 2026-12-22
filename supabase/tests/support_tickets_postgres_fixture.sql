-- Disposable PostgreSQL fixture for support ticket RLS integration tests.
-- Synthetic identities and shops only; never run against production.

create role anon nologin;
create role authenticated nologin;

create schema auth;
create table auth.users (id uuid primary key);

create function auth.jwt()
returns jsonb
language sql stable
as $function$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$function$;

create function auth.uid()
returns uuid
language sql stable
as $function$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), '')::uuid,
    nullif(auth.jwt() ->> 'sub', '')::uuid
  );
$function$;

grant usage on schema auth to authenticated;
grant execute on function auth.jwt() to authenticated;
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
create policy business_members_read_self
  on public.business_members for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.business_members to authenticated;
