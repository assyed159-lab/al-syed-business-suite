-- READ-ONLY diagnostic for the existing cash-register request ledger.
-- SELECT-only: no schema, policy, or data changes are made.
-- Run in Supabase SQL Editor before designing any cash-ledger migration.

-- 1) Exact table columns, types, nullability, defaults.
select
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'cash_register_transactions'
order by ordinal_position;

-- 2) RLS enabled/forced and every policy expression.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  p.polname as policy_name,
  p.polcmd as command,
  p.polpermissive as permissive,
  pg_get_expr(p.polqual, p.polrelid, true) as using_expression,
  pg_get_expr(p.polwithcheck, p.polrelid, true) as check_expression
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'public'
  and c.relname = 'cash_register_transactions'
order by p.polname;

-- 3) Table and column privileges granted to application roles.
select
  grantee,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'cash_register_transactions'
  and grantee in ('anon', 'authenticated', 'service_role')
order by grantee, privilege_type;

-- 4) Triggers and trigger functions.
select
  trigger_name,
  event_manipulation,
  action_timing,
  action_orientation,
  action_statement
from information_schema.triggers
where trigger_schema = 'public'
  and event_object_table = 'cash_register_transactions'
order by trigger_name, event_manipulation;

-- 5) Aggregate integrity counts only; no customer or staff details are returned.
select
  count(*) as total_requests,
  count(*) filter (where branch_id is null) as requests_without_branch,
  count(*) filter (where status = 'pending') as pending_requests,
  count(*) filter (where status = 'approved') as approved_requests,
  count(*) filter (where status = 'rejected') as rejected_requests,
  count(*) filter (where transaction_type = 'cash_in') as cash_in_requests,
  count(*) filter (where transaction_type = 'cash_out') as cash_out_requests
from public.cash_register_transactions;

-- 6) Branch/business ownership consistency for non-null branch IDs.
select
  count(*) as requests_with_invalid_branch_business_pair
from public.cash_register_transactions c
left join public.branches b
  on b.id = c.branch_id
 and b.business_id = c.business_id
where c.branch_id is not null
  and b.id is null;

-- 7) Available unique constraints and indexes for safe approval/idempotency design.
select
  i.relname as index_name,
  pg_get_indexdef(ix.indexrelid) as index_definition
from pg_index ix
join pg_class t on t.oid = ix.indrelid
join pg_class i on i.oid = ix.indexrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname = 'cash_register_transactions'
order by i.relname;
