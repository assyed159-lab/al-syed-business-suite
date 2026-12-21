-- Restore the read permissions required by the cloud UI. RLS remains the
-- authority and existing restrictive branch policies continue to apply.
GRANT SELECT ON TABLE
  public.cash_register_transactions,
  public.cash_ledger_entries,
  public.sale_payments
TO authenticated;

-- No direct client mutation is permitted for these financial records.
REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.cash_register_transactions,
  public.cash_ledger_entries,
  public.sale_payments
FROM anon, authenticated;
