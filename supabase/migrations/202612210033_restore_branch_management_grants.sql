-- Restore the table privileges required by branch management UI.
-- RLS remains enabled; all branch writes are still restricted to business admins.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.branches TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.branch_memberships TO authenticated;

-- Branch users may discover only branches they are actively assigned to.
-- Business admins retain access to every branch in their business.
DROP POLICY IF EXISTS "Branch access limits visible branches" ON public.branches;
CREATE POLICY "Branch access limits visible branches"
  ON public.branches
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (public.has_branch_access(business_id, id, 'view'));
