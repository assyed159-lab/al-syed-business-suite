# Offline POS readiness audit

Audit date: 2026-12-30  
Scope: current-main offline replay candidate, schema-v2 hardening and POS tax integration review.

## Verified candidate behavior

- The Vite PWA shell is precached, but this does not make live Supabase business data available offline.
- Online POS remains authoritative through the server-side atomic `commit_pos_sale` RPC and a stable idempotency key.
- The offline replay backend, schema-v2 envelope, IndexedDB outbox and replay runner are wired into the draft `src/Sales.jsx` POS flow behind `VITE_OFFLINE_POS_CHECKOUT_ENABLED`. The flag is opt-in; missing/false values keep offline checkout and background replay disabled. The UI integration is newly ported and still requires exact-head CI and browser acceptance.
- Offline branch snapshots are scoped by business, branch and user. Product records use a POS-only allowlist (ID, name, sale price, quantity, code, barcode, SKU and category); purchase cost, supplier identifiers, wholesale price, margin and internal notes are not persisted in the offline catalogue.
- Offline sale envelope schema v2 preserves the original UUID, customer identity/contact/address, line items, tax settings and calculated tax base/amount, split payment allocations, and physical cash received.
- The v2 replay adapter validates the saved tax and tender arithmetic before submission. It sends the original sale UUID as the server idempotency key and the captured price/tax quote as expected values.
- The isolated replay runner checks business/branch/user identity before and immediately before submission, replays queued sales in order, marks a row synced only after the server returns a sale ID and invoice number, returns transient network failures to pending, and retains permanent price/stock/permission failures as conflicts.
- The candidate server RPC migration validates the authenticated actor and branch Sales-create permission, checks product/branch identity and expected prices, locks and compares the captured tax settings for new replay, and delegates final totals, stock, receipts, ledger and idempotency writes to the canonical atomic POS RPC. It is not deployed to production.
- Offline voucher redemption is intentionally unsupported. It is rejected rather than being converted to a manual discount.
- Recovery export format v2 preserves tax, split tender, physical cash and customer contact/address details while excluding session secrets. Legacy v1 rows remain exportable under their legacy validation rules, but v1 rows are not automatically replayed by the v2 adapter.
- The POS currently blocks offline checkout when tax is enabled. Tax-aware v2 envelope/replay validation exists, but tax-enabled offline sale acceptance has not been completed.

## Release decision

**Offline POS is not approved for real-shop use or production activation.** The candidate code is present in the integration branch, but the feature flag remains default-off and the candidate server migration has not been applied to production. PR #264's current online tax/returns/store-credit implementation still requires deliberate combination with this offline branch and a complete combined test run. Separate passing branch checks do not establish combined correctness.

## Required release gates

1. Verify the newly wired offline queue/replay UI against the existing POS Tax/Returns/Store Credit flow; preserve online checkout, tax, returns, exchange and customer-credit behavior.
2. Run the full build, Node regression, PostgreSQL atomic replay, RLS, tax/split-tender, store-credit, stock transfer, backup and recovery test matrix on the exact combined head.
3. Review the ordered migration chain and replay RPC permissions against the live schema in an isolated environment. Do not apply candidate migrations to production without explicit owner approval.
4. Browser-test airplane mode, stale snapshots, price drift, stock conflicts, duplicate clicks, server commit followed by network timeout, app restart, quota failure, branch/account switching, logout and session expiry.
5. Confirm tax-disabled offline checkout first; keep tax-enabled offline checkout blocked until tax snapshot and calculation behavior is accepted end-to-end.
6. Keep the feature flag off until the migration is deployed through an owner-approved release and the shop acceptance process is complete.

## Safety constraints

- Never show a cloud-confirmed invoice or claim cloud stock changed before server confirmation.
- Never silently delete pending, syncing, conflict or unknown non-synced outbox records.
- Never generate a new idempotency key when retrying an existing queued sale.
- Do not trust cached prices, stock or client totals as authoritative; the server must validate and commit the transaction.
- Do not store passwords, access tokens, refresh tokens or service-role credentials in offline snapshots or outbox records.
- Do not make production database, Auth/RLS, Edge Function, payment, stock or financial changes without reviewed migrations, integration tests, rollback planning and explicit owner approval.
