# Unified Cash Ledger: Cloud Transaction Design

Status: schema migration committed to GitHub; not applied to live Supabase. Atomic posting RPCs and application integration remain pending.

## Current verified state

- POS sales, customer collections, returns/refunds, purchases and supplier payments are still stored by the browser's branch-local storage helpers.
- Cash In / Cash Out requests are stored in `public.cash_register_transactions`. New requests start as `pending`; only approved requests count in the existing Cash Register totals.
- The Reports cash movement panel reconstructs movements from local operational records and now also fetches approved cash-register requests for the selected branch.
- The reconstructed report is not an authoritative cash balance: it combines records from separate writes and sources, and the operational records are not yet persisted through one database transaction.
- Payment methods such as JazzCash, Easypaisa and Bank are not physical cash. Future balances must be separated by payment account/method; a single “cash drawer” total must include only actual cash movements.

## Target architecture

Create an append-only `public.cash_ledger_entries` table with at least:

- `id` UUID primary key.
- `business_id`, `branch_id` with a composite FK to `branches(id, business_id)`.
- `entry_type`: sale_receipt, customer_collection, customer_refund, purchase_payment, supplier_payment, approved_cash_in, approved_cash_out, opening_balance, closing_adjustment.
- `direction`: in or out.
- `amount`: positive numeric(14,2); direction determines the sign.
- `payment_method`: Cash, JazzCash, Easypaisa, Bank, or an explicitly configured account identifier.
- `source_table`, `source_id`, and `source_event_id` for traceability.
- `idempotency_key` unique per business to prevent duplicate posting on retry.
- `occurred_at`, `created_at`, `created_by`.
- Optional `reference`, `party_label`, and non-sensitive metadata JSON.

Never update or delete a posted ledger entry through the normal application. The migration revokes direct INSERT/UPDATE/DELETE from anon and authenticated roles; only future vetted server-side RPCs should post entries. Corrections use a compensating reversal entry that references the original entry and records an audit reason. The migration currently provides read access subject to branch view permission.

## Atomic operations required

1. **POS checkout RPC**: authenticate with `auth.uid()`; validate business and branch membership plus create-sale permission; lock the relevant stock rows; verify current stock, prices, discounts, voucher usage and customer; calculate totals on the server; insert sale and sale items; update stock; write one ledger entry for the actual amount received by payment method; record change separately as change given (not revenue); commit all changes together.
2. **Customer collection RPC**: lock the invoice; re-check remaining due; validate positive amount and method; update received/due and payment history; write ledger entry; commit together.
3. **Return/refund RPC**: lock original invoice and returnable quantities; validate prior returns; update returned quantities and stock disposition; offset outstanding due first; only write a cash/bank outflow when an actual refund payout is confirmed. Pending manual refunds must not create a posted cash entry.
4. **Purchase RPC**: validate supplier and branch; insert purchase/items; update stock; write outgoing ledger entry only for amount actually paid.
5. **Supplier payment RPC**: lock supplier balance/related records; validate amount; write supplier payment and ledger entry together.
6. **Cash request approval RPC**: lock a pending request; ensure reviewer is an authorized business admin; transition exactly once to approved/rejected; if approved, create one matching ledger entry in the same transaction. Reject duplicate review attempts.

## Balance rules

- Cash drawer balance = cash opening balance + posted Cash inflows - posted Cash outflows.
- JazzCash, Easypaisa and Bank balances are separate payment accounts; never add them to physical drawer cash.
- Customer store-credit applications reduce customer due but are non-cash and must not post as receipts.
- Voucher discounts, sales returns that only offset due, and change given are not cash receipts.
- A refund record marked paid by a user is only a manual attestation. The production RPC should capture payout actor, timestamp, method, and external reference where available.
- Pending and rejected cash requests do not affect any balance.
- Historical reconstruction must not be silently imported as authoritative ledger entries without a reconciliation and duplicate-prevention plan.

## Authorization and integrity gates

- Enable RLS; require active business and branch membership for every read/write.
- Enforce module/action permissions inside RPCs, not only in React navigation.
- Revoke direct client INSERT/UPDATE/DELETE on the ledger from anon/authenticated roles; expose only narrowly scoped RPCs.
- Derive actor identity from `auth.uid()`, never trust a client-supplied actor ID.
- Validate payment method against configured payment accounts and ensure branch/business ownership.
- Unique idempotency key per source event.
- Use row locks for invoice, stock, supplier balance, cash request and voucher rows.
- Add audit metadata for approvals, reversals and adjustments.
- Keep service-role credentials server-side only.

## Remaining preconditions before live application and RPC rollout

1. Inspect the live Supabase schema, current constraints, RLS policies, grants, and deployed migration history. Repository SQL files alone do not prove the live database matches them.
2. Confirm the actual sales/sale_items, purchases/purchase_items, supplier_payments and customer payment-history schema.
3. Resolve staff invitation/login membership compatibility and confirm exact permission keys.
4. Define whether payment method values map to separate payment accounts or only reporting categories.
5. Reconcile current localStorage records and define a one-time, idempotent migration/import strategy.
6. Back up the database and test migrations/RPCs against a staging project first.

## Acceptance tests

- Two simultaneous checkouts cannot sell the same last stock unit.
- Repeating an RPC with the same idempotency key never double-decrements stock or double-posts money.
- Failed checkout/purchase/collection/refund rolls back all parent, child, stock and ledger writes.
- A staff member cannot post to another branch or use an ungranted module action.
- Pending/rejected cash requests create no ledger entry; a request can be approved only once.
- A pending refund creates no outflow; a confirmed payout creates exactly one outflow.
- Store credit and discounts never inflate cash receipts.
- Cash, JazzCash, Easypaisa and Bank balances reconcile independently.
- Every posted entry is traceable to its source and actor; corrections are reversal entries.
