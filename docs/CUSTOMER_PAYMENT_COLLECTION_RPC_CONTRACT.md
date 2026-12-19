# Customer Payment Collection RPC Contract

Status: design specification only. The `sale_payments` ledger migration is committed but has not been applied to Supabase. No payment RPC exists yet and the UI continues to use the current local workflow.

## Verified schema basis

The inspected live schema has `sales(id, business_id, customer_id, total, received, remaining, ...)`, with a unique `(business_id,id)` key. It does not currently have a dedicated customer payment table. The new migration `202612190002_sale_payment_ledger.sql` proposes `sale_payments` as an append-only receipt/refund ledger linked to the sale by `(business_id,sale_id)`.

## Proposed RPC

Function: `public.collect_sale_payment(p_sale_id uuid, p_idempotency_key uuid, p_amount numeric, p_payment_method text, p_reference text default null, p_note text default null)`

The business and branch must be derived from the locked sale row. The client must not supply or override either identifier.

## Transaction requirements

1. Require `auth.uid()`; reject anonymous callers.
2. Validate positive finite amount and an allowed payment method.
3. Lock the target sale row with `SELECT ... FOR UPDATE`.
4. Verify the caller is an active member of the sale's business and has branch create/collection permission under the final permission contract.
5. Check the idempotency key within the business. If an identical request already exists, return the original result without applying the payment twice. If the key is reused for different sale/amount/method data, reject it.
6. Reject overpayment unless the final product policy explicitly supports customer advance credit. Do not silently turn change into a negative due.
7. Insert one `sale_payments` receipt row using `auth.uid()` as `received_by`.
8. Update `sales.received` and `sales.remaining` in the same transaction, preserving nonnegative due and the existing sale total.
9. Return the sale totals and payment row. Any error rolls back both writes.

## Refund and reversal rules

- Never update or delete a posted payment row.
- A refund is a separate positive-amount `entry_type='refund'` row and must be bounded by the refundable amount.
- Refund payout authorization and the cash/bank payout ledger must be part of the same atomic transaction in a later contract.
- Historical sales already contain `received` and `remaining` values but no itemized receipt history. Do not fabricate historical payment rows during migration.

## Required tests before enabling

- Correct receipt and due recalculation.
- Concurrent collections against one invoice serialize correctly.
- Duplicate retry returns the original result without duplicate receipt.
- Reused idempotency key with different payload is rejected.
- Overpayment, wrong-business sale, inactive member, wrong branch, and missing permission are rejected.
- A failure after ledger insert rolls back both ledger and sale totals.
- Legacy invoices retain their existing received/due values.
- Refunds cannot exceed the paid amount or create a negative sale receipt balance.

## Release gate

Do not switch customer collection UI to this RPC until the migration is reviewed and applied in staging, the RPC is implemented and tested against the actual Supabase schema, RLS is verified with staff/admin test accounts, and rollback/backups are confirmed.
