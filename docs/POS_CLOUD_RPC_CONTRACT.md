# POS Cloud RPC Contract (Implementation Specification)

Status: specification only. No RPC, table, RLS policy, or live Supabase data has been changed. The 2026-12-19 read-only schema inspection found no `branches` table; current transaction RPC client parameters therefore use `p_business_id`, matching the existing sales/purchases `business_id` columns. Branch-level scoping remains a future schema phase.

This contract translates the current browser checkout and purchase forms into trusted database transactions. It must be reconciled with the actual Supabase schema diagnostic output before any SQL implementation.

## Common rules

Both RPCs must be callable only by authenticated users. The actor is always derived from `auth.uid()`; never accept a user ID, business ID, role, permission result, product price, stock quantity, total, profit, or voucher-use count as authoritative client input.

Each request carries:
- `p_idempotency_key`: client-generated UUID, unique per intended operation and retained unchanged for retries.
- `p_business_id`: selected branch UUID.
- `p_payload`: JSON object containing transaction details.

The database must persist the idempotency key with a unique constraint scoped to business and operation type. Repeating the same key returns the original committed transaction result; reusing a key with a different normalized payload must fail. A failed transaction must leave no partial transaction or stock movement.

Authorization must verify active business membership and the branch-specific action permission using trusted database functions. A branch ID supplied by the browser is a selector, not proof of access.

## Checkout RPC

Suggested signature (final types/names depend on inspected schema):

`public.commit_pos_sale(p_business_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Expected payload fields:
- `customer_id`: optional UUID; null for walk-in customer.
- `customer_snapshot`: optional name/phone/address for receipt display only; never overrides a registered customer record.
- `lines`: non-empty array of `{product_id, quantity}`. Client price, cost, line total and stock values are ignored.
- `manual_discount`: requested amount or percentage only if the caller has the separate discount permission.
- `voucher_code`: optional code; voucher validation and redemption count are database-owned.
- `payment`: `{method, received_amount}`; method must be in the approved set configured for the business.
- `client_created_at`: optional diagnostic timestamp only; server timestamp is authoritative.

Within one transaction:
1. Resolve the business from p_business_id; require it to match the authenticated user's authorized business membership and validate sales-create permission.
2. Validate customer belongs to the same business, if supplied.
3. Validate each product belongs to this business and branch and is saleable.
4. Aggregate duplicate product lines, lock product rows in stable product-ID order, then validate available quantity.
5. Load authoritative prices/costs and compute subtotal, permitted discounts, voucher discount, total, cost and profit.
6. Lock and validate voucher row if supplied; enforce expiry, minimum spend, active state, branch scope and remaining-use limit. Increment usage only within this transaction.
7. Validate received amount is non-negative; calculate remaining due and change on the server. Change is not revenue or a cash receipt.
8. Insert sale header and sale item rows; decrement stock; append inventory movement rows; persist payment method and initial receipt metadata.
9. Store idempotency result and commit.

Response should contain only committed identifiers and server-calculated values: sale ID/invoice number, subtotal, discounts, total, cost/profit if authorized to view, received, due, change, and stock-after values. The UI must not announce success until this response is returned.

## Purchase RPC

Suggested signature:

`public.commit_purchase(p_business_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Expected payload fields:
- `supplier_id`: existing supplier UUID, or a supplier snapshot if the schema supports safe creation in the same transaction.
- `supplier_snapshot`: name, phone and address only for an allowed new supplier flow.
- `invoice_number`: optional supplier invoice reference.
- `lines`: non-empty array of `{product_id, quantity, unit_cost}`.
- `payment`: `{method, paid_amount}`.

Within one transaction:
1. Validate purchase-create permission and supplier ownership.
2. Validate each product belongs to the same business and branch.
3. Aggregate duplicate product lines and lock product rows in stable ID order.
4. Validate quantities and costs; compute line totals and purchase total on the server.
5. Validate initial payment is between zero and purchase total.
6. Insert purchase header and purchase item rows.
7. Increase stock and append inventory movement rows.
8. Persist initial supplier payment and remaining supplier balance in the same transaction.
9. Persist idempotency result and commit.

Response includes committed purchase ID, total, paid, remaining, and stock-after values.

## Separate payment RPCs

Later customer collections and supplier payments must be append-only payment events, not edits that overwrite original receipts:
- `record_customer_collection`: lock the invoice, validate branch and collect-payment permission, reject amount above current due, append payment event and update due atomically.
- `record_supplier_payment`: lock the purchase/supplier balance, validate business membership and payment permission, append payment event and update due atomically.

Returns, exchanges, store-credit redemption, refunds, cash approvals and voucher redemption need their own idempotent RPCs with the same transaction and permission rules. A return must not silently create a paid refund; an actual payout must be separately confirmed and recorded.

## Required tests before UI cutover

- Concurrent last-unit checkout: exactly one succeeds.
- Same idempotency key retry: exactly one sale/purchase exists and retry returns same result.
- Same key with altered payload: rejected.
- Voucher final redemption race: no over-redemption.
- Staff without discount permission cannot apply a manual discount, even through direct RPC.
- Staff assigned to another branch cannot submit branch/product/customer/supplier IDs from this branch.
- Insufficient stock, invalid quantity, invalid payment, inactive product, and DB error leave all tables and stock unchanged.
- Disconnect after commit and retry returns the committed result.
- Purchase stock increases, supplier balance and payment event all agree.
- Owner/admin/manager/staff/unassigned users tested through direct API calls, not only the React interface.

## Preconditions before SQL implementation

1. Run `supabase/diagnostics/inspect_cloud_transaction_schema.sql` against the actual project and save output.
2. Confirm exact column types, constraints, foreign keys, triggers, existing policies, function definitions and indexes.
3. Resolve schema gaps for idempotency keys and inventory movement history.
4. Build and test migrations in staging with a recoverable backup.
5. Reconcile existing browser-local data and obtain owner approval before changing source of truth.
6. Deploy and test the RPCs before enabling any UI cloud-write path.

## Current application behavior

The current Sales and Purchases forms write several browser-local records separately and use best-effort rollback. This contract is the target design, not implemented cloud behavior.
