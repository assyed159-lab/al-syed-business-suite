# Supplier Payment RPC Contract

Status: design specification only. The append-only event-table migration is committed but not applied to Supabase. Existing Purchases UI still writes the legacy browser-local `supplier_payments` collection.

## Verified behavior and schema

The current UI records supplier-wide payments against the selected supplier's aggregate outstanding balance; it does not allocate a payment to one purchase invoice. The inspected database has `suppliers(id,business_id,...)`, `purchases(id,business_id,supplier_id,total,paid,remaining,...)`, and a legacy `supplier_payments` table. The legacy payment table has no branch relationship or purchase allocation key.

The new `supplier_payment_events` table is branch-scoped and links each event to a stable supplier ID. It intentionally does not modify legacy `supplier_payments`.

## Proposed RPC

`public.record_supplier_payment(p_business_id uuid, p_branch_id uuid, p_idempotency_key uuid, p_supplier_id uuid, p_amount numeric, p_payment_method text, p_payment_date date, p_reference text default null, p_note text default null) returns jsonb`

The caller's identity is always `auth.uid()`. Business/branch identifiers are checked against the selected supplier and active branch membership; client-supplied IDs are not trusted.

## Transaction requirements

1. Require an authenticated caller and active business membership.
2. Verify `has_branch_access(business_id, branch_id, 'create')` and the final supplier-payment module permission.
3. Lock the supplier row and relevant open purchase rows for that supplier/branch in a deterministic order.
4. Recalculate outstanding as the sum of eligible purchase balances minus prior valid supplier payment allocations/events. Do not rely on supplier name/phone as identity.
5. Reject invalid/non-positive amounts and amounts above the recalculated outstanding balance unless an explicit supplier-advance feature is later approved.
6. Insert one append-only `supplier_payment_events` row with the actor from `auth.uid()`.
7. Allocate the payment to one or more eligible purchases using \`supplier_payment_allocations\`. Lock selected purchase rows in deterministic ID order; verify every purchase belongs to the same business, branch and supplier; reject allocations above each invoice's remaining amount or above the payment amount. Update each purchase's paid/remaining fields in the same transaction. Any unallocated remainder must be rejected until an explicit supplier-advance feature is approved.
8. Post one matching outgoing cash-ledger entry in the same transaction. Cash affects the drawer; JazzCash, Easypaisa and Bank remain separate accounts.
9. Enforce idempotency: same key and same normalized payload returns the original event; same key with different supplier, branch, amount or method is rejected.
10. Return the event and authoritative outstanding balance. Any failure rolls back all records and balance changes.

## Migration and rollout gates

- Apply branch foundation and operational RLS migrations first, then \`202612190003_supplier_payment_events.sql\`, then \`202612190004_supplier_payment_allocations.sql\`.
- Verify supplier composite keys, branch assignment and all relevant RLS/grants in staging.
- Decide and implement purchase-level allocation versus supplier-level account ledger before enabling the RPC.
- Do not copy legacy localStorage supplier payments into this table automatically. Reconcile and import them once with a stable deduplication key.
- Keep current UI on local storage until RPC implementation and staging acceptance tests pass.

## Required tests

- Supplier and branch mismatch denied.
- Staff without supplier-payment create permission denied.
- Duplicate retry does not double-post.
- Concurrent payments cannot overpay supplier outstanding.
- Wrong supplier, inactive branch, invalid amount and overpayment rejected.
- Cash, JazzCash, Easypaisa and Bank are posted to separate account balances.
- Allocation cannot cross supplier, branch or business boundaries.
- Multiple invoices can be paid in one event; one invoice can receive multiple events.
- Total allocations must equal the payment event amount unless a future approved advance flow is used.
- Failure at any step rolls back event, allocation, purchase balance and cash-ledger writes.
- Existing legacy payments remain visible and are not silently duplicated.
