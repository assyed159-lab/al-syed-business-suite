-- Supplier payment history is read-only through branch-scoped RLS.
GRANT SELECT ON public.supplier_payment_events TO authenticated;
GRANT SELECT ON public.supplier_payment_allocations TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.supplier_payment_events FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.supplier_payment_allocations FROM anon, authenticated;
