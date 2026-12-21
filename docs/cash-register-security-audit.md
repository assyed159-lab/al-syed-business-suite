# Cash Register Security and Ledger Acceptance Audit

**Status:** Integration work on the draft PR branch; production unchanged.  
**Date:** 2026-12-21  
**Test environment:** Disposable PostgreSQL 16 only.

## Reviewed behavior

- Staff cash-in/cash-out requests are created through a SECURITY DEFINER RPC, not direct table INSERT.
- Pending and rejected requests must not affect the cash ledger.
- Only a business admin can approve/reject a request.
- Approval updates request status and posts one append-only cash-ledger event in the same transaction.
- Opening balance is admin-only and unique per branch/payment method.
- Daily closing is admin-only, branch-scoped, compares counted balances to ledger balances, requires physical cash count and rejects future/duplicate dates.
- Cash ledger summary is server-side and branch-scoped.

## Defects addressed in the integration branch

1. **Cash request creation had no idempotency key.** A retry after a lost response could create another pending request. New migration `20261221130000_cash_request_idempotency_and_review_replay.sql` adds a nullable idempotency UUID and unique partial index, requires a stable key in the request RPC, locks the key, compares the full request payload and returns the original request on replay.
2. **Approved-request replay could return success with no ledger entry.** This was possible for historical approved requests because the original cash approval migration explicitly did not backfill old rows. The new migration requires the expected approved ledger event, verifies the original review note, and raises a manual-reconciliation error if an approved request has no matching ledger event or a rejected request unexpectedly has one.
3. **Client retry keys were not stable.** The UI now retains request/opening-balance keys for the same payload until a confirmed response, and passes those keys into the RPC helpers. Replayed approved/rejected requests show the actual persisted status rather than a misleading "pending" message.
4. **Approved response validation was weak.** The client now requires a ledger entry ID before showing an approval as successful.

## Disposable PostgreSQL acceptance coverage

New fixture and test:
- `supabase/tests/cash_register_postgres_fixture.sql`
- `supabase/tests/cash_register_postgres.test.sql`

The tests cover request create/replay/payload mismatch, staff review denial, admin approval/replay with exactly one ledger entry, review-note mismatch, conflicting decision rejection, rejected request with no ledger event, historical approved request without ledger refusing false success, opening-balance replay and duplicate-method rejection, ledger summary totals, daily closing variance, duplicate closing and future-date rejection.

Workflow:
- Added a third isolated job `cash-register-postgres` to `.github/workflows/transaction-postgres-check.yml`.
- It applies the base cash request, approval, summary, opening balance, daily close, secure RPC and new idempotency/replay migrations, then runs the SQL integration suite.

## Remaining considerations

- Daily closing is unique per business/branch/date and duplicate submissions are rejected; it does not yet replay a previously completed closing after a lost response.
- Opening balance RPC itself supports idempotency; the UI now reuses the same key for a same-payload retry.
- The action-specific cash staff permissions from migration `20261221080000_staff_module_permissions.sql` are covered by the separate staff-permission migration tests; this cash fixture exercises the underlying branch create/view and business-admin boundaries.

**Verification:** all eight required PR workflows completed successfully for test commit `da9c6c29105b43bd23da2f10e74b6ba9f3087cfe`. The POS/Purchase workflow's three PostgreSQL jobs all passed: transaction, sales-returns/exchanges/store-credit, and cash-register. Build, migration syntax, Edge Function type check, cloud stock transfer, cloud backup, business settings RLS and subscription checks also passed. No production migration, grant, policy, setting or business data was changed.
