# POS Cloud RPC Contract (Implementation Specification)

Status: implementation preparation. The private idempotency registry migration exists in GitHub but has not been applied to Supabase. No POS/purchase RPC has been implemented, and the existing local-first UI remains unchanged.

## Verified database boundary

The read-only Supabase schema inspection on 2026-12-19 found that shops are represented by `public.businesses` and operational records use `business_id`. It did not find a live `public.branches` table.

Therefore, in the current schema phase:

- `p_business_id` means the UUID of the selected `public.businesses` record. It is not a branch UUID.
- The authenticated user's active business membership must authorize that exact business.
- The client must not send a `branch_id` to a business-only RPC.
- Branch-level authorization must not be claimed until the branch foundation and staff-permission migrations have been applied and verified in staging.

Branch migrations and the unified cash ledger migration are present in GitHub but are not proof that those tables exist in the live Supabase project. In particular, `202612190005_unified_cash_ledger.sql` has a foreign key to `public.branches`; it must not be applied before the branch foundation and its dependencies.

## Idempotency registry foundation

Migration `supabase/migrations/202612190006_business_transaction_idempotency.sql` adds `public.business_transaction_requests` with:

- A unique key for each `(business_id, operation, idempotency_key)`.
- The original JSONB request payload, so a retry can be compared exactly rather than trusting a client-supplied hash.
- The committed JSONB result and completion timestamp.
- The authenticated actor and server creation timestamp.
- RLS enabled and all direct privileges revoked from `PUBLIC`, `anon`, and `authenticated`.

This migration is infrastructure only. It does not create a sale or purchase, and it must not be treated as enabling cloud checkout. The future RPC must claim the registry row, perform all operational writes, and save the result in the same database transaction. A failed transaction must roll back the claim and every operational write together. A repeated key with the same payload returns the saved result; a repeated key with a different payload fails.

## Common rules

Both RPCs must be callable only by authenticated users. The actor is always derived from `auth.uid()`; never accept a user ID, role, permission result, product price, stock quantity, total, profit, or voucher-use count as authoritative client input.

Each request carries:

- `p_business_id`: selected `public.businesses.id`.
- `p_idempotency_key`: client-generated UUID, created once per intended operation and retained unchanged for retries.
- `p_payload`: JSON object containing transaction details.

Authorization must verify `auth.uid()`, active membership in `p_business_id`, and the server-side permission for the requested action. Business membership alone must not grant owner-only actions such as unrestricted discounts, refunds, staff management, or financial reporting.

## Checkout RPC

Suggested signature (final names/types must be reconciled with the complete live schema):

`public.commit_pos_sale(p_business_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Expected payload fields:

- `customer_id`: optional UUID; null for walk-in customer.
- `customer_snapshot`: optional receipt-only name/phone/address; must not override a registered customer.
- `lines`: non-empty array of `{product_id, quantity}`. Client price, cost, line total and stock values are ignored.
- `manual_discount`: requested amount or percentage only when the caller has the specific discount permission.
- `voucher_code`: optional; validation and redemption count are database-owned.
- `payment`: `{method, received_amount}`; method must be in the approved set.
- `client_created_at`: optional diagnostic timestamp only; server time is authoritative.

Within one database transaction:

1. Require the authenticated caller to be an active member of `p_business_id` and validate sales-create permission.
2. Validate the optional customer belongs to the same business.
3. Validate every product belongs to the same business and is active/saleable.
4. Aggregate duplicate product lines, lock product rows in stable product-ID order, then validate available stock.
5. Load authoritative prices/costs and compute subtotal, permitted discounts, voucher discount, total, cost and profit.
6. Lock and validate the voucher; enforce expiry, minimum spend, active state, business scope and remaining-use limit. Increment usage only in this transaction.
7. Validate received amount; calculate due and change on the server. Change is not revenue or an additional cash receipt.
8. Insert sale header and sale items; decrement stock; append inventory movements; persist the initial payment.
9. If the branch foundation and unified cash ledger have been applied and verified in staging, derive the authorized branch on the server and append the matching cash/account ledger entry in this same transaction. Do not invent or trust a client branch ID in the current business-only schema phase.
10. Store the idempotency result and commit.

The response contains only committed identifiers and server-calculated values: sale ID/invoice number, subtotal, discounts, total, received, due, change, and stock-after values. Profit/cost is returned only to callers authorized to view it. The UI must not announce success until this response is returned.

## Purchase RPC

Suggested signature:

`public.commit_purchase(p_business_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Expected payload fields:

- `supplier_id`: existing supplier UUID.
- `supplier_snapshot`: optional display details only; must not replace a registered supplier identity.
- `invoice_number`: optional supplier invoice reference.
- `lines`: non-empty array of `{product_id, quantity, unit_cost}`.
- `payment`: `{method, paid_amount}`.

Within one database transaction:

1. Validate active business membership and purchase-create permission.
2. Validate supplier and every product belong to the same business.
3. Aggregate duplicate product lines and lock product rows in stable ID order.
4. Validate quantities/costs and calculate line totals and purchase total on the server.
5. Validate initial payment is between zero and purchase total.
6. Insert purchase header and purchase items.
7. Increase stock and append inventory movements.
8. Persist initial supplier payment and purchase paid/remaining values atomically.
9. When the branch foundation and unified ledger are active in staging, derive the branch server-side and post the matching outgoing account entry in the same transaction.
10. Persist idempotency result and commit.

The response includes committed purchase ID, total, paid, remaining, and stock-after values.

## Separate payment, refund and return RPCs

Customer collections and supplier payments must be append-only events, not edits that overwrite original receipts:

- `record_customer_collection`: lock the sale, validate business membership and collection permission, reject amounts above current due, append the receipt event, update sale received/remaining, and post the incoming account ledger entry atomically once the ledger migration is available.
- `record_supplier_payment`: lock the supplier and eligible purchase invoices, validate business membership and payment permission, allocate the full payment to eligible invoices, update paid/remaining values, append the payment event and post the outgoing account ledger entry atomically.
- Refunds and returns require separate idempotent RPCs. A return must not silently create a cash refund; actual payout requires explicit authorization and a matching outgoing ledger entry in the same transaction.

## Required tests before UI cutover

- Concurrent last-unit checkout: exactly one request succeeds.
- Same idempotency key retry: exactly one sale/purchase exists and retry returns the same result.
- Same key with altered payload: rejected.
- Voucher final-redemption race: no over-redemption.
- Staff without discount permission cannot apply a manual discount through direct RPC.
- Cross-business product/customer/supplier IDs are rejected.
- Insufficient stock, invalid quantity, invalid payment, inactive product and injected DB error leave all tables and stock unchanged.
- Disconnect after commit and retry returns the committed result.
- Purchase stock, supplier payable, payment event and cash/account entry reconcile.
- Owner/admin/manager/staff/unassigned users are tested through direct API calls, not only the React UI.
- Branch isolation tests are added only after branch migrations are applied to a disposable staging database.

## Preconditions before SQL implementation

1. Confirm the exact live column types, nullability, defaults and constraints for the operational tables. The constraints/indexes/policies/triggers/function inspections are now reviewed, but the complete operational column output is still required before writing table-specific RPC SQL.
2. Confirm the exact existing permission helper and its execute grants; the observed `link_business_to_group` function also calls `public.is_group_owner(uuid)`, which must be reviewed.
3. Design and add inventory movement history with a verified schema and idempotency rules.
4. Decide and verify the branch rollout order. Do not apply branch-dependent migrations or the unified cash ledger before their prerequisites exist in staging.
5. Build and test migrations/RPCs in staging with a recoverable backup.
6. Reconcile existing browser-local data and obtain owner approval before changing the source of truth.
7. Deploy and test RPCs before enabling any UI cloud-write path.

## Current application behavior

The current POS sales, purchases, returns, exchanges, customer store-credit applications, and manual inventory stock adjustments use guarded multi-record browser-storage batches where related records must change together. These are still best-effort localStorage operations with rollback; they are not server-side atomic transactions, do not synchronize across devices, and are not a substitute for a cloud database commit. The cloud RPC client helpers and secure idempotency-key generator already exist in `src/supabase.js` and `src/cloudTransactionUtils.js`, but the forms remain local-first and must not call these RPCs until the matching SQL functions are deployed and tested.
