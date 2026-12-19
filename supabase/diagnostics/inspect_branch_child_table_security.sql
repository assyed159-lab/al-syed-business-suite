-- READ-ONLY diagnostic for branch-scoping transactional child tables.
-- SELECT-only: this script does not change schema, policies, or data.
-- Run in the Supabase SQL Editor before designing child-table RLS.

-- 1) Exact columns, types, nullability, and defaults.
select
  c.table_schema,
  c.table_name,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name in ('sale_items', 'purchase_items', 'supplier_payments')
order by c.table_name, c.ordinal_position;

-- 2) All constraints and their exact referenced columns.
select
  ns.nspname as schema_name,
  tbl.relname as table_name,
  con.conname as constraint_name,
  con.contype as constraint_type,
  pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con
join pg_class tbl on tbl.oid = con.conrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname = 'public'
  and tbl.relname in ('sale_items', 'purchase_items', 'supplier_payments')
order by tbl.relname, con.contype, con.conname;

-- 3) RLS state and every current policy expression.
select
  ns.nspname as schema_name,
  tbl.relname as table_name,
  tbl.relrowsecurity as rls_enabled,
  tbl.relforcerowsecurity as rls_forced,
  pol.polname as policy_name,
  pol.polcmd as command,
  pol.polpermissive as permissive,
  pg_get_expr(pol.polqual, pol.polrelid, true) as using_expression,
  pg_get_expr(pol.polwithcheck, pol.polrelid, true) as check_expression
from pg_class tbl
join pg_namespace ns on ns.oid = tbl.relnamespace
left join pg_policy pol on pol.polrelid = tbl.oid
where ns.nspname = 'public'
  and tbl.relname in ('sale_items', 'purchase_items', 'supplier_payments')
order by tbl.relname, pol.polname;

-- 4) Foreign-key relationships to parent and product/customer/supplier tables.
select
  con.conrelid::regclass as child_table,
  con.conname as constraint_name,
  pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con
where con.contype = 'f'
  and con.conrelid in (
    'public.sale_items'::regclass,
    'public.purchase_items'::regclass,
    'public.supplier_payments'::regclass
  )
order by con.conrelid::regclass::text, con.conname;

-- 5) Triggers and trigger functions, if any.
select
  event_object_table as table_name,
  trigger_name,
  event_manipulation,
  action_timing,
  action_orientation,
  action_statement
from information_schema.triggers
where trigger_schema = 'public'
  and event_object_table in ('sale_items', 'purchase_items', 'supplier_payments')
order by event_object_table, trigger_name, event_manipulation;

-- 6) Relevant parent-table columns for safe EXISTS-based policy design.
select
  table_name,
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('sales', 'purchases', 'suppliers', 'branches')
order by table_name, ordinal_position;
