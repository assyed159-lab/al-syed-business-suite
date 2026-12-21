-- Remove non-application table privileges from client roles.
-- RLS does not protect TRUNCATE; REFERENCES and TRIGGER are not needed by the browser app.
revoke truncate, references, trigger on table
  public.branch_memberships,
  public.branches,
  public.cash_ledger_entries,
  public.cash_register_closings,
  public.cash_register_transactions,
  public.sale_payments,
  public.supplier_payment_allocations,
  public.supplier_payment_events,
  public.voucher_redemptions,
  public.vouchers
from public, anon, authenticated;
