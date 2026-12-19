# Customer, Supplier, Return and Exchange Cloud RPC Contract

Status: implementation specification only. No live database objects or data have been changed. Exact table and column names must be reconciled with the live schema diagnostic before SQL is written.

## Design principles

- Every financial action is an append-only business event with a stable client idempotency UUID.
- Actor identity comes from `auth.uid()`; business and branch are resolved and authorized on the server.
- The server re-reads current balances and locks the invoice, supplier balance, credit, returnable sale lines or stock rows before calculating.
- Client-supplied amounts are requests, not authoritative totals. Server-side values and current balances determine what can be posted.
- A retry with the same key and same normalized payload returns the original result. A retry with the same key but a different payload is rejected.
- Payment method identifies a separate account/category (Cash, JazzCash, Easypaisa, Bank). Only Cash affects the physical drawer.
- No browser-local multi-key write is described as atomic or cloud synchronized.

## 1. Customer collection

Suggested RPC:

`public.record_customer_collection(p_branch_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Payload:
- `sale_id`: invoice UUID/ID using the actual schema type.
- `amount`: requested positive amount.
- `payment_method`: configured method/account identifier.
- `reference`: optional external transfer/reference text.

Transaction:
1. Verify authenticated caller has sales/customer-collection permission for the invoice branch.
2. Lock the invoice row and verify it belongs to the requested branch/business.
3. Recalculate outstanding due from authoritative invoice/payment events; reject closed, cancelled or fully paid invoices.
4. Validate amount is positive and no greater than current due.
5. Append a payment event with actor, amount, method, timestamp, reference and idempotency key.
6. Update invoice received/remaining fields only if the schema keeps denormalized balances; derive them from payment events otherwise.
7. Append exactly one cash-ledger entry for the amount received.
8. Commit all writes together.

The response returns payment event ID, invoice ID, accepted amount, payment method and new due. The UI must show success only after the RPC commits.

## 2. Supplier payment

Suggested RPC:

`public.record_supplier_payment(p_branch_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Payload:
- `purchase_id` or supplier balance reference, based on the verified data model.
- `supplier_id` where needed for consistency validation.
- `amount`, `payment_method`, optional `reference` and `note`.

Transaction:
1. Verify purchase/supplier-payment permission for the selected branch.
2. Lock the purchase or authoritative supplier balance record.
3. Verify purchase, supplier and branch/business ownership agree.
4. Recalculate unpaid balance from purchase and prior payment events.
5. Reject non-positive amount or amount greater than current outstanding.
6. Append supplier payment event; update denormalized paid/remaining only if retained by schema.
7. Append one outgoing cash-ledger entry to the selected payment account.
8. Commit all writes together.

Avoid relying on supplier name/phone as the only identity key. Preserve stable supplier and purchase IDs.

## 3. Return and refund

Suggested RPC:

`public.commit_sale_return(p_branch_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Payload:
- `sale_id`
- `lines`: array of `{sale_item_id, quantity, disposition}`; disposition is resalable/restock or damaged/non-resalable.
- `reason`
- Optional `refund_payout`: requested payout method and amount, but it is not proof that money has actually been paid.

Transaction:
1. Verify return permission and lock the original invoice plus relevant sale-item rows.
2. Validate each line belongs to the invoice; sum prior completed returns and ensure cumulative quantity never exceeds sold quantity.
3. Recalculate return value from the original discounted sale-item amounts, not current product prices.
4. Restock only items explicitly marked resalable; damaged items go to a separate damaged/stock-adjustment disposition and must not increase saleable quantity.
5. Apply return value against invoice outstanding first.
6. If return value exceeds due, create a pending refund obligation, not an immediate cash outflow.
7. Update returned quantities and invoice balances, append return records and stock movements, and commit atomically.
8. Record actual refund payout in a separate `confirm_customer_refund` RPC after staff confirms the transfer/cash was actually paid. That RPC locks the pending refund, checks refund permission, validates amount/method, transitions it exactly once, and appends one outgoing ledger entry.

A refund cannot be marked paid twice. The audit record must retain payer, approver/actor, timestamp, payment account, external reference where available, and original refund obligation.

## 4. Exchange

Suggested RPC:

`public.commit_sale_exchange(p_branch_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Payload:
- `sale_id`
- `returned_lines`: original sale-item IDs and quantities with restock disposition.
- `replacement_lines`: product IDs and quantities; server fetches current replacement prices and costs.
- `payment`: optional amount and method when customer pays the difference.
- `store_credit_choice`: explicit choice only when customer is owed a positive difference.

Transaction:
1. Verify exchange permission and lock invoice, sale lines and all affected product rows in deterministic order.
2. Validate remaining returnable quantity and replacement product branch ownership/availability.
3. Calculate returned value using original discounted line values and replacement value using current authorized prices.
4. Keep any pre-existing invoice due separate from the exchange price difference. Do not silently net old debt into the new exchange amount.
5. If replacement exceeds return value, collect only the price difference now; record remaining pre-existing invoice due separately.
6. If return value exceeds replacement value, create customer store credit only after an explicit customer/owner choice; otherwise create a pending refund obligation.
7. Update inventory, returned quantities, exchange record, payment event or credit event, invoice balance and cash ledger in one transaction.
8. Never increase cash received for store credit. Never mark a cash refund paid as part of the exchange unless an actual payout is confirmed.

## 5. Store-credit issuance and redemption

Issuance:
- Credit must originate from an approved return/exchange settlement or an authorized adjustment.
- Store stable customer ID, branch/business scope, original return/exchange ID, issued amount, remaining amount, status, actor and timestamp.
- Do not issue unassigned credit for a registered customer's balance unless the owner explicitly approves that workflow.
- Do not create a cash-ledger inflow when issuing credit.

Redemption RPC:

`public.apply_customer_store_credit(p_branch_id uuid, p_idempotency_key uuid, p_payload jsonb) returns jsonb`

Payload: `credit_id`, `sale_id`, `amount`.

Transaction:
1. Verify credit-redemption permission and lock credit and invoice rows in a deterministic order.
2. Validate both belong to the same customer and allowed business/branch scope.
3. Recalculate available credit and invoice due; reject closed/void/expired credit or paid/cancelled invoice.
4. Require amount greater than zero and no greater than both balances.
5. Append a redemption event; update credit remaining/status and invoice due.
6. Do not change cash received and do not append a cash-ledger entry.
7. Commit atomically.

## Permission keys to define and test

Use an explicit permission matrix, not the current generic UI route visibility:
- `sales.collect_payment`
- `purchases.record_supplier_payment`
- `sales.create_return`
- `sales.confirm_refund_payout`
- `sales.create_exchange`
- `customers.issue_store_credit`
- `customers.redeem_store_credit`
- `cash.approve_request`

The final key names must be consistent across the database functions, staff assignment UI, migration defaults and authorization tests. Business admins may have an explicit bypass through the existing trusted admin helper; branch staff must receive only explicit grants.

## Required staging tests

- Two simultaneous customer collections cannot collect more than invoice due.
- Two supplier payments cannot overpay the same purchase.
- Repeating a payment/return/exchange/refund/credit RPC with same key creates no duplicate financial event.
- Reusing a key with changed amount, invoice, method or line quantities fails.
- Cumulative returns cannot exceed original sold quantities.
- Damaged returned items never increase saleable stock.
- Return amount offsets due before any refund obligation is created.
- Pending refund is absent from cash outflow; confirmed payout posts once.
- Exchange keeps old due separate from replacement difference.
- Store credit redemption is limited by both credit balance and invoice due, and is never counted as cash.
- Staff without each individual permission is denied through direct API/RPC calls.
- Cross-branch and cross-business identifiers are denied.
- Any failure rolls back invoice, stock, payment, credit, return and ledger writes together.

## Schema and deployment gates

1. Run the repository read-only schema diagnostics against the actual Supabase project.
2. Verify whether sale IDs, purchase IDs and supplier payment relationships are UUIDs or text/numeric identifiers; do not assume the suggested signatures are executable as written.
3. Confirm actual return/exchange/credit tables, foreign keys, RLS policies, payment fields, triggers and unique constraints.
4. Add idempotency and append-only event structures only after schema review.
5. Test functions with owner, admin, manager, authorized staff, unauthorized staff and unassigned users in staging.
6. Reconcile localStorage records without deleting them; use dry-run import and duplicate detection.
7. Obtain explicit owner approval before switching production UI writes to cloud RPCs.

## Current implementation boundary

The existing React workflows for customer collections, store-credit redemption, supplier payments, returns, exchanges and refund confirmation use browser-local branch storage. Their current writes and rollback attempts are not atomic cloud transactions. This document specifies the future trusted database behavior only.
