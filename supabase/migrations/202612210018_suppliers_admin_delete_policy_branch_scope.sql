-- Remove the remaining permissive business-wide supplier delete policy.
-- Deletion must be authorized by the branch-scoped delete policy only.
DROP POLICY IF EXISTS suppliers_admin_delete ON public.suppliers;
