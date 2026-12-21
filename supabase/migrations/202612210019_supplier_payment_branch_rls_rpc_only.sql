-- Restrict supplier payment event/allocation visibility and policy checks
-- to branch-scoped policies. All payment writes remain secure-RPC-only.
DROP POLICY IF EXISTS "Members can add supplier payment events" ON public.supplier_payment_events;
DROP POLICY IF EXISTS "Members can view supplier payment events" ON public.supplier_payment_events;
DROP POLICY IF EXISTS "Members can add supplier payment allocations" ON public.supplier_payment_allocations;
DROP POLICY IF EXISTS "Members can view supplier payment allocations" ON public.supplier_payment_allocations;

REVOKE INSERT, UPDATE, DELETE ON public.supplier_payment_events FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.supplier_payment_allocations FROM anon, authenticated;
GRANT SELECT ON public.supplier_payment_allocations TO authenticated;
