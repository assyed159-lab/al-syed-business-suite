-- READ-ONLY staff permission data preflight.
-- Reports aggregate shapes/counts only; does not expose emails, Auth IDs or
-- individual permission documents. Does not modify schema or records.

-- 1) Existing branch assignment counts by role and active state.
select
  role,
  is_active,
  count(*) as assignment_count
from public.branch_memberships
group by role, is_active
order by role, is_active;

-- 2) Count assignments using the legacy flat permission shape.
-- The current app writer stores only view/create/edit/delete at the root.
select
  count(*) as total_assignments,
  count(*) filter (
    where permissions ?| array['view','create','edit','delete']
  ) as assignments_with_legacy_flat_keys,
  count(*) filter (
    where permissions ?| array[
      'dashboard','sales','inventory','purchases','customers','suppliers',
      'expenses','cash_register','invoices','reports','vouchers',
      'stock_transfers','staff','branches','settings'
    ]
  ) as assignments_with_module_keys,
  count(*) filter (
    where jsonb_typeof(permissions) <> 'object'
  ) as non_object_permission_documents
from public.branch_memberships;

-- 3) Detect malformed values in the current flat permission keys.
select
  count(*) filter (where permissions ? 'view' and jsonb_typeof(permissions->'view') <> 'boolean') as malformed_view_values,
  count(*) filter (where permissions ? 'create' and jsonb_typeof(permissions->'create') <> 'boolean') as malformed_create_values,
  count(*) filter (where permissions ? 'edit' and jsonb_typeof(permissions->'edit') <> 'boolean') as malformed_edit_values,
  count(*) filter (where permissions ? 'delete' and jsonb_typeof(permissions->'delete') <> 'boolean') as malformed_delete_values
from public.branch_memberships;

-- 4) Verify active branch assignments point to a branch in the same business.
select count(*) as invalid_active_branch_assignments
from public.branch_memberships bm
left join public.branches br
  on br.id = bm.branch_id
 and br.business_id = bm.business_id
where bm.is_active = true
  and br.id is null;

-- 5) Count branch assignments whose Auth user has zero, one or multiple
-- business/group memberships. This identifies provisioning mismatches without
-- exposing any user identifiers.
with membership_counts as (
  select
    bm.user_id,
    count(distinct bmem.business_id) as business_membership_count,
    count(distinct bgm.group_id) as group_membership_count
  from public.branch_memberships bm
  left join public.business_members bmem
    on bmem.user_id = bm.user_id
   and bmem.business_id = bm.business_id
  left join public.businesses b
    on b.id = bm.business_id
  left join public.business_group_members bgm
    on bgm.user_id = bm.user_id
   and bgm.group_id = b.group_id
  where bm.is_active = true
  group by bm.user_id
)
select
  count(*) as active_assigned_users,
  count(*) filter (where business_membership_count = 0) as without_business_membership,
  count(*) filter (where business_membership_count > 1) as with_multiple_business_memberships,
  count(*) filter (where group_membership_count = 0) as without_matching_group_membership,
  count(*) filter (where group_membership_count > 1) as with_multiple_matching_group_memberships
from membership_counts;

-- 6) Check whether the current authorization helper accepts only flat action
-- names. Read function definition; this query intentionally does not execute it.
select
  p.oid::regprocedure as function_signature,
  pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'has_branch_access';

-- Rollout gate:
-- The existing frontend saveBranchMembership() normalizes permissions to the
-- four flat keys view/create/edit/delete. The current has_branch_access()
-- checks one top-level key whose value must be the literal JSON boolean true.
-- Do not switch to nested module/action grants until the writer, helper/RPC
-- authorization, RLS policies, migration defaults and direct API tests all
-- move together. Missing keys must deny access.
