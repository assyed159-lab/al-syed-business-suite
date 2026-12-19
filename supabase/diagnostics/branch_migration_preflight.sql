-- READ-ONLY branch migration preflight.
-- Run before any production RLS or transactional RPC migration.
-- Returns aggregate counts only; no customer, product, invoice, or staff details.
-- This script does not modify data or schema.

-- 1) Branch coverage and invalid ownership pairs on known parent tables.
select 'products' as table_name,
       count(*) as total_rows,
       count(*) filter (where branch_id is null) as missing_branch_rows,
       count(*) filter (where branch_id is not null and b.id is null) as invalid_branch_business_rows
from public.products p
left join public.branches b on b.id = p.branch_id and b.business_id = p.business_id
union all
select 'sales', count(*),
       count(*) filter (where branch_id is null),
       count(*) filter (where branch_id is not null and b.id is null)
from public.sales p
left join public.branches b on b.id = p.branch_id and b.business_id = p.business_id
union all
select 'purchases', count(*),
       count(*) filter (where branch_id is null),
       count(*) filter (where branch_id is not null and b.id is null)
from public.purchases p
left join public.branches b on b.id = p.branch_id and b.business_id = p.business_id
union all
select 'customers', count(*),
       count(*) filter (where branch_id is null),
       count(*) filter (where branch_id is not null and b.id is null)
from public.customers p
left join public.branches b on b.id = p.branch_id and b.business_id = p.business_id
union all
select 'expenses', count(*),
       count(*) filter (where branch_id is null),
       count(*) filter (where branch_id is not null and b.id is null)
from public.expenses p
left join public.branches b on b.id = p.branch_id and b.business_id = p.business_id
union all
select 'suppliers', count(*),
       count(*) filter (where branch_id is null),
       count(*) filter (where branch_id is not null and b.id is null)
from public.suppliers p
left join public.branches b on b.id = p.branch_id and b.business_id = p.business_id
union all
select 'cash_register_transactions', count(*),
       count(*) filter (where branch_id is null),
       count(*) filter (where branch_id is not null and b.id is null)
from public.cash_register_transactions p
left join public.branches b on b.id = p.branch_id and b.business_id = p.business_id
order by table_name;

-- 2) Businesses with no active default branch.
select count(*) as businesses_without_active_default_branch
from public.businesses b
where not exists (
  select 1 from public.branches br
  where br.business_id = b.id
    and br.is_default = true
    and br.is_active = true
);

-- 3) Branches without any active branch membership.
-- Business admins may still have cross-branch access through is_business_admin().
select count(*) as active_branches_without_active_staff_assignment
from public.branches br
where br.is_active = true
  and not exists (
    select 1 from public.branch_memberships bm
    where bm.business_id = br.business_id
      and bm.branch_id = br.id
      and bm.is_active = true
  );

-- 4) Duplicate active branch membership rows should be impossible under the
-- (branch_id,user_id) primary key, but this query checks the expected invariant.
select count(*) as duplicate_active_branch_user_pairs
from (
  select branch_id, user_id
  from public.branch_memberships
  where is_active = true
  group by branch_id, user_id
  having count(*) > 1
) duplicates;

-- 5) Parent/child RLS coverage summary; inspect exact expressions separately
-- with inspect_branch_child_table_security.sql.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  count(p.polname) as policy_count,
  count(p.polname) filter (where p.polpermissive = false) as restrictive_policy_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'public'
  and c.relname in (
    'products','sales','purchases','customers','expenses','suppliers',
    'cash_register_transactions','sale_items','purchase_items','supplier_payments'
  )
group by c.relname, c.relrowsecurity, c.relforcerowsecurity
order by c.relname;

-- GO/NO-GO:
-- Do not apply a new branch security migration if any parent table has
-- missing_branch_rows > 0 or invalid_branch_business_rows > 0.
-- Do not enable child-table writes until their exact FK relationships and
-- RLS expressions have been reviewed in the child-table diagnostic.
-- A zero count is necessary, not sufficient: verify staging access tests too.
