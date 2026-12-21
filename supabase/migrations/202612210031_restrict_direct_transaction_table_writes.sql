-- Financial transaction records are written only by audited SECURITY DEFINER RPCs.
-- Keep direct reads where the application uses them, but prevent clients from
-- bypassing atomic stock, balance, payment and cash-ledger updates.
REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.sales,
  public.sale_items,
  public.purchases,
  public.purchase_items,
  public.sale_payments
FROM anon, authenticated;

-- supplier_payments is the legacy unallocated payment table. The application
-- now uses supplier_payment_events + supplier_payment_allocations through the
-- secure commit_supplier_payment RPC. It has no branch_id and is not queried
-- by the current application, so remove direct client access entirely.
REVOKE ALL ON TABLE public.supplier_payments FROM anon, authenticated;
DROP POLICY IF EXISTS supplier_payments_member_insert ON public.supplier_payments;
DROP POLICY IF EXISTS supplier_payments_member_select ON public.supplier_payments;
DROP POLICY IF EXISTS supplier_payments_member_update ON public.supplier_payments;
DROP POLICY IF EXISTS supplier_payments_admin_delete ON public.supplier_payments;

COMMENT ON TABLE public.supplier_payments IS
  'Legacy unallocated supplier payment table; client access revoked. Current payments use supplier_payment_events and supplier_payment_allocations via secure RPC.';
