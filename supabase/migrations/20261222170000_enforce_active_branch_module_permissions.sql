-- Ensure staff module permissions cannot authorize operations on an inactive branch.
-- Business admins retain their existing branch-management behavior.
create or replace function public.has_branch_module_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_module text,
  p_action text,
  p_legacy_action text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.is_business_admin(p_business_id)
    or exists (
      select 1
      from public.branches b
      join public.branch_memberships bm
        on bm.branch_id = b.id
       and bm.business_id = b.business_id
      where b.id = p_branch_id
        and b.business_id = p_business_id
        and b.is_active = true
        and bm.user_id = (select auth.uid())
        and bm.is_active = true
        and case
          when jsonb_typeof(bm.permissions -> p_module) = 'object'
            then coalesce(
              bm.permissions #>> array[p_module, p_action],
              'false'
            ) = 'true'
          else coalesce(
            bm.permissions ->> coalesce(p_legacy_action, p_action),
            'false'
          ) = 'true'
        end
    );
$function$;

revoke all on function public.has_branch_module_access(uuid,uuid,text,text,text)
  from public, anon;
grant execute on function public.has_branch_module_access(uuid,uuid,text,text,text)
  to authenticated;
