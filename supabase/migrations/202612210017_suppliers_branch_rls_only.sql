-- Restrict supplier access to the branch-scoped policies.
-- Older business-wide policies were permissive and could bypass branch access.
DROP POLICY IF EXISTS suppliers_member_delete ON public.suppliers;
DROP POLICY IF EXISTS suppliers_member_insert ON public.suppliers;
DROP POLICY IF EXISTS suppliers_member_select ON public.suppliers;
DROP POLICY IF EXISTS suppliers_member_update ON public.suppliers;
