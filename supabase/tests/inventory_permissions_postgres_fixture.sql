-- Disposable PostgreSQL fixture for inventory permission migration integration tests.
-- Reuses the stock audit schema, trigger hardening and minimal business fixtures.
\ir stock_transfers_postgres_fixture.sql

create role service_role nologin;
create or replace function auth.role()
returns text language sql stable
as $function$
 select nullif(current_setting('request.jwt.claim.role',true),'');
$function$;

create table public.business_members (
 business_id uuid not null references public.businesses(id),
 user_id uuid not null,
 role text not null,
 primary key (business_id,user_id)
);

create table public.branch_memberships (
 business_id uuid not null references public.businesses(id),
 branch_id uuid not null,
 user_id uuid not null,
 role text not null,
 permissions jsonb not null default '{}'::jsonb,
 is_active boolean not null default true,
 updated_at timestamptz not null default now(),
 primary key (branch_id,user_id)
);

alter table public.products enable row level security;
grant select on public.products to authenticated;
create policy "Inventory fixture permissive product read"
 on public.products as permissive for select to authenticated using (true);
