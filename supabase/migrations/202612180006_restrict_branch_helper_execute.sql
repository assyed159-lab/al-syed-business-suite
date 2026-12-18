-- Al Syed Business Suite: restrict branch authorization helper execution.
-- RLS policies call this helper as the authenticated application user.
-- Anonymous callers must not be able to probe branch membership through it.

revoke all on function public.has_branch_access(uuid, uuid, text) from public;
revoke all on function public.has_branch_access(uuid, uuid, text) from anon;
grant execute on function public.has_branch_access(uuid, uuid, text) to authenticated;

comment on function public.has_branch_access(uuid, uuid, text) is
  'RLS authorization helper. Executable by authenticated users only; returns true for business admins or active branch members with an explicitly true permission.';
