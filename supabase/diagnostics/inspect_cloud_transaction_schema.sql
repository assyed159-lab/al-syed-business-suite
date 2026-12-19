-- READ-ONLY diagnostic for the cloud POS / purchase transaction design.
-- SELECT-only: no tables, policies, functions, or data are modified.
-- Run this before writing transactional RPC migrations.

-- 1) Exact columns for every core operational table involved in checkout/purchase.
select
  c.table_name,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name in (
    'products',
    'sales',
    'sale_items',
    'customers',
    'vouchers',
    'purchases',
    'purchase_items',
    'suppliers',
    'supplier_payments',
    'branches',
    'branch_memberships'
  )
order by c.table_name, c.ordinal_position;

-- 2) Primary, unique, foreign-key, and check constraints.
select
  tbl.relname as table_name,
  con.conname as constraint_name,
  con.contype as constraint_type,
  pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con
join pg_class tbl on tbl.oid = con.conrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname = 'public'
  and tbl.relname in (
    'products',
    'sales',
    'sale_items',
    'customers',
    'vouchers',
    'purchases',
    'purchase_items',
    'suppliers',
    'supplier_payments'
  )
order by tbl.relname, con.contype, con.conname;

-- 3) RLS state and policies for the transaction tables.
select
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
  and tbl.relname in (
    'products',
    'sales',
    'sale_items',
    'customers',
    'vouchers',
    'purchases',
    'purchase_items',
    'suppliers',
    'supplier_payments'
  )
order by tbl.relname, pol.polname;

-- 4) Indexes that matter for stock locking, branch reads, and parent-child joins.
select
  tbl.relname as table_name,
  idx.relname as index_name,
  pg_get_indexdef(i.indexrelid) as index_definition
from pg_index i
join pg_class tbl on tbl.oid = i.indrelid
join pg_class idx on idx.oid = i.indexrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname = 'public'
  and tbl.relname in (
    'products',
    'sales',
    'sale_items',
    'purchases',
    'purchase_items',
    'supplier_payments'
  )
order by tbl.relname, idx.relname;

-- 5) Triggers and trigger function names on operational tables.
select
  event_object_table as table_name,
  trigger_name,
  event_manipulation,
  action_timing,
  action_orientation,
  action_statement
from information_schema.triggers
where trigger_schema = 'public'
  and event_object_table in (
    'products',
    'sales',
    'sale_items',
    'purchases',
    'purchase_items',
    'supplier_payments'
  )
order by event_object_table, trigger_name, event_manipulation;

-- 6) Existing functions whose names suggest transaction, stock, voucher,
-- branch, or permission behavior. Definitions help avoid duplicate RPCs.
select
  p.oid::regprocedure as function_signature,
  pg_get_function_result(p.oid) as return_type,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace ns on ns.oid = p.pronamespace
where ns.nspname = 'public'
  and (
    p.proname ilike '%sale%'
    or p.proname ilike '%purchase%'
    or p.proname ilike '%stock%'
    or p.proname ilike '%voucher%'
    or p.proname ilike '%branch%'
    or p.proname ilike '%permission%'
  )
order by p.proname, p.oid::regprocedure::text;
