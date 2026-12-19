# Cash, Collections and Refund Ledger — Implementation Plan

## Current state verified in source

- POS invoices are stored in branch-scoped browser storage through `saveBranchData("sales", ...)`.
- Initial POS receipts include `received`, `paymentMethod`, `remaining`, and `change`.
- Later customer collections append `paymentHistory` entries with amount, method, and ISO date, then rewrite the invoice in browser storage.
- Returns update the invoice, stock, and `sales_returns` in separate browser-storage writes. Refunds currently record method and `pending_manual_refund` status, but do not create a cash-register payout transaction.
- Cash In / Cash Out requests are a separate Supabase table. Requests start pending; only approved rows affect the Cash Register summary. They are not yet linked to POS receipts, customer collections, supplier payments, or returns.
- Reports currently combine browser-local sales, purchases, expenses, supplier payments, and returns. The payment-method summary is a reporting reconstruction, not a reconciled bank or drawer balance.
- Branch-level RLS policies exist for cash-register transactions, but the current cash request table is not the unified accounting ledger.

## Required ledger model

Use an append-only branch ledger with one row per real movement:
- `sale_receipt`: initial amount actually received at checkout, excluding change returned to the customer.
- `customer_collection`: later payment against an invoice.
- `customer_refund`: actual refund payout, not merely a return approval.
- `supplier_payment`: actual supplier cash/bank payment.
- `cash_in` / `cash_out`: approved manual cash movement.
- `opening_balance` / `closing_adjustment`: controlled opening and reconciliation entries.

Every row should include business_id, branch_id, transaction_type, amount > 0, payment_method, occurred_at, created_at, created_by, source_type, source_id, idempotency_key, and optional notes/attachment metadata. Keep reversals as separate linked entries; never edit/delete a posted movement.

## Atomic workflows

1. Checkout: validate invoice, compute change, save invoice + items + stock decrement + receipt ledger row in one database transaction.
2. Customer collection: lock invoice, validate outstanding, append payment history/ledger row, update balance atomically.
3. Return: validate returnable quantities, update stock and invoice settlement, create return record; create refund ledger row only when payout is actually completed.
4. Supplier payment: update supplier balance and append ledger movement atomically.
5. Cash request: pending request is not a ledger movement. Approval should atomically create one ledger row and mark request approved; idempotency prevents double posting.
6. Reports: aggregate posted ledger rows by branch, period, and payment method. Pending requests must never affect balances.

## Security requirements

- Derive actor from auth.uid(); never trust a client-supplied user ID.
- Enforce active business and branch membership and specific module/action permission server-side.
- Validate source record belongs to the same business and branch.
- Enforce unique idempotency keys per business to prevent duplicate retries.
- Do not permit ordinary staff to edit/delete posted ledger entries.
- Only authorized managers can approve cash requests; enforce the approval and ledger insert in one database transaction.
- Add audit metadata for reversals, approvals, and reconciliation.

## Migration and rollout gates

- Do not apply schema changes automatically from the web app.
- Inspect the live Supabase schema and applied migration history first; back up the database.
- Build and test RPC functions against a staging project, including rollback, duplicate retries, cross-branch denial, and concurrent payment/return attempts.
- Migrate historical browser records only after a reviewed import plan with duplicate detection and reconciliation totals.
- Enable cloud posting per workflow only after all required tables, RLS policies, and RPC functions are deployed and verified.

## Explicitly not complete yet

This document is a design/acceptance contract only. It does not create a live ledger, change Supabase, or claim the current browser-local sales and refund flows are cloud-atomic.
