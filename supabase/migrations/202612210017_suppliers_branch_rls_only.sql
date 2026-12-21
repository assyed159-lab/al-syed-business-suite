-- Restrict supplier access to branch-scoped policies only.
-- Older business-wide policies were permissive and could bypass branch access.
DROP POLICY IF EXISTS suppliers_member_delete ON public.suppliers;
DROP POLICY IF EXISTS suppliers_member_insert ON public.suppliers;
DROP POLICY IF EXISTS suppliers_member_select ON public.suppliers;
DROP POLICY IF EXISTS suppliers_member_update ON public.suppliers;
DROP POLICY IF EXISTS suppliers_admin_delete ON public.suppliers;
