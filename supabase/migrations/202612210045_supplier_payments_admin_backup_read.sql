-- Preserve the legacy supplier payment rows in admin-only cloud exports.
-- This table predates supplier_payment_events and has no branch_id, so access
-- is deliberately limited to authenticated business administrators only.
-- No INSERT, UPDATE, DELETE, TRUNCATE, or anon privileges are granted.

grant select on table public.supplier_payments to authenticated;

drop policy if exists "Business admins can view legacy supplier payments"
  on public.supplier_payments;

create policy "Business admins can view legacy supplier payments"
  on public.supplier_payments
  for select
  to authenticated
  using ((select public.is_business_admin(business_id)));
