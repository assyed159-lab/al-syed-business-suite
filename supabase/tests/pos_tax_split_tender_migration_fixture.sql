-- Disposable schema for applying tax migrations to the real current-main RPC bodies.
-- The function definitions are generated from their canonical migration sources by
-- prepare_pos_tax_rpc_fixture.mjs. This fixture does not connect to production.
create role anon nologin;
create role authenticated nologin;

create schema auth;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select null::uuid $$;

-- The RPCs use these row types in declarations. Their dependent SQL is not executed
-- by this migration-only test; the disposable fixture validates the actual rewritten
-- PL/pgSQL definitions and their schema changes.
create table public.business_settings (business_id uuid primary key);
create table public.sales (id uuid primary key);
create table public.sale_items (id uuid primary key);
create table public.products (id uuid primary key);
create table public.sales_returns (id uuid primary key);
create table public.sales_return_items (id uuid primary key);
create table public.sales_exchanges (id uuid primary key);
create table public.sales_exchange_items (id uuid primary key);

\\i supabase/tests/.generated_pos_tax_rpc_functions.sql
