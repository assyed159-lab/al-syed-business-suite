-- READ-ONLY diagnostic: staff identity and invitation compatibility
-- Run in the Supabase SQL Editor only when preparing the staff-auth rollout.
-- This script performs SELECTs only; it does not create, update, or delete data.

-- 1) Exact columns, types, nullability, and defaults for identity/branch tables.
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
  and c.table_name in (
    'businesses',
    'business_members',
    'business_group_members',
    'branches',
    'branch_memberships'
  )
order by c.table_name, c.ordinal_position;

-- 2) Primary, unique, foreign-key, and check constraints on those tables.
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
  and tbl.relname in (
    'businesses',
    'business_members',
    'business_group_members',
    'branches',
    'branch_memberships'
  )
order by tbl.relname, con.contype, con.conname;

-- 3) RLS enabled/forced status and policies on those tables.
select
  ns.nspname as schema_name,
  tbl.relname as table_name,
  tbl.relrowsecurity as rls_enabled,
  tbl.relforcerowsecurity as rls_forced,
  pol.polname as policy_name,
  pol.polcmd as command,
  pg_get_expr(pol.polqual, pol.polrelid, true) as using_expression,
  pg_get_expr(pol.polwithcheck, pol.polrelid, true) as check_expression
from pg_class tbl
join pg_namespace ns on ns.oid = tbl.relnamespace
left join pg_policy pol on pol.polrelid = tbl.oid
where ns.nspname = 'public'
  and tbl.relname in (
    'businesses',
    'business_members',
    'business_group_members',
    'branches',
    'branch_memberships'
  )
order by tbl.relname, pol.polname;

-- 4) Triggers on those tables (including trigger function names).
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
    'businesses',
    'business_members',
    'business_group_members',
    'branches',
    'branch_memberships'
  )
order by event_object_table, trigger_name, event_manipulation;

-- 5) Relevant helper function signatures and definitions.
select
  p.oid::regprocedure as function_signature,
  pg_get_function_result(p.oid) as return_type,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace ns on ns.oid = p.pronamespace
where ns.nspname = 'public'
  and p.proname in (
    'is_business_member',
    'is_business_admin',
    'has_branch_access'
  )
order by p.proname, p.oid::regprocedure::text;

-- 6) Auth user metadata used by current app code (no credentials or tokens).
-- This only reports available Auth columns, not user records.
select
  table_schema,
  table_name,
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'auth'
  and table_name = 'users'
  and column_name in ('id', 'email', 'email_confirmed_at', 'raw_user_meta_data', 'created_at')
order by ordinal_position;
