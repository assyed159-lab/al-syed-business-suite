-- Al Syed Business Suite: harden branch permission evaluation.
-- Avoid casting arbitrary JSON text to boolean; malformed permission values
-- must deny access instead of raising a database error.

create or replace function public.has_branch_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_permission text default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_business_admin(p_business_id)
    or exists (
      select 1
      from public.branch_memberships bm
      where bm.business_id = p_business_id
        and bm.branch_id = p_branch_id
        and bm.user_id = auth.uid()
        and bm.is_active = true
        and (
          p_permission is null
          or coalesce(bm.permissions ->> p_permission, 'false') = 'true'
        )
    );
$$;

comment on function public.has_branch_access(uuid, uuid, text) is
  'Returns true for business admins or active branch members with an explicitly true permission. Missing, false, or malformed permission values deny access.';
