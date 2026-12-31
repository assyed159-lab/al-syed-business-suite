# Offline POS server replay compatibility review

Review date: 2026-12-24
Ported to current mainline: `d1fef154a3d41ff0a34bb6744e5d63e7bff94d77`
Scope: source-level comparison of the offline sale envelope and the existing atomic POS RPC.
No production database was queried or changed.

## Existing server transaction behavior

The current `public.commit_pos_sale(p_business_id uuid, p_idempotency_key uuid, p_payload jsonb)` implementation in `supabase/migrations/202612200001_atomic_pos_purchase_rpcs.sql` already provides a useful foundation:

- Requires an authenticated actor and checks branch access before processing.
- Claims an idempotency key scoped to business and operation; a retry with a different JSON payload is rejected.
- Locks product rows and validates current active product, branch ownership, and available stock.
- Calculates subtotal and line totals using the **current database product sale_price**, not a price supplied by the client.
- Writes sale header, line items, stock decrement, payment receipt, cash ledger, and idempotency result in one database transaction.
- Uses the idempotency key to produce a deterministic fallback invoice number.
- Later migrations add replay evidence checks for the saved sale and receipt ledger.

## Compatibility gaps that block safe offline replay

1. **Payload naming and shape differ.** Offline envelope fields are camelCase (`branchId`, `customerId`, `paymentMethod`, `items[].productId`, `items[].unitPrice`); the RPC expects snake_case (`branch_id`, `customer_id`, `payment_method`, `items[].product_id`). A reviewed adapter is required.
2. **Offline price is not honored by the RPC.** The envelope records a unit price, but the RPC deliberately calculates from the current server catalog price. If the catalog price changes while the device is offline, replay could charge a different amount than the customer agreed to. Do not replay until the server contract explicitly compares the recorded quote with the authoritative current price and returns a price-conflict result, or implements a separately authorized price-lock policy.
3. **Stale stock is a real conflict.** The RPC checks current stock under row locks. A sale queued offline can fail when stock has been sold or transferred elsewhere. The client must retain the full sale, show a clear conflict, and never silently rewrite quantity or mark it synced.
4. **Server invoice and totals are authoritative.** The local envelope must remain provisional. The client must use the returned sale ID, invoice number, totals, receipt, and change only after the RPC commits.
5. **Retry identity must remain stable.** Every attempt for one queued sale must reuse the same UUID idempotency key and byte-for-byte equivalent JSONB payload. A modified sale must be treated as a new, explicitly approved transaction, not retried under the old key.
6. **Permission contract needs review.** The current RPC checks generic branch `create` access. Granular `sales.create` enforcement must be confirmed before enabling offline sales for staff roles.

## Required server contract before enabling replay

- Add a server-side offline replay contract through a reviewed migration; do not edit the production function directly.
- Validate actor, business, branch, active membership, and granular sales permission.
- Accept the stable client transaction UUID and compare exact request payload on every retry.
- Validate every product against the selected branch and compare each recorded unit-price quote with current authoritative price; reject price drift with a structured conflict response unless a formally authorized price-lock rule is implemented.
- Recheck and lock current stock, and return a structured stock conflict without losing the queued sale.
- Commit sale, line items, stock movement, receipt, cash ledger, and idempotency result atomically.
- Return authoritative sale ID, invoice number, totals, amount received, remaining balance, and change.
- Test same-key/same-payload replay, same-key/different-payload rejection, stale stock, price drift, concurrent last-unit checkout, partial payment, and server/network timeout after commit.
- The client must query by the same idempotency key after an ambiguous network timeout; it must not generate a new key.

## Decision

Offline checkout and reconnect replay remain disabled. The IndexedDB layer is storage-only until the server replay contract and real-browser acceptance tests are complete. Existing online checkout remains unchanged.


## POS tax and split-tender compatibility addendum — 2026-12-30

- The current offline sale envelope is explicitly `schemaVersion: 2` (see `src/offlinePosUtils.js`); its replay payload includes the exact tax settings captured for the local quote: enabled flag, configured rate, label and inclusive/exclusive mode. The earlier `schema-v2` wording was inaccurate and is corrected here.
- The candidate `commit_offline_pos_sale` locks the business settings row and compares all four captured values before accepting a **new** replay. If settings changed while the device was offline, the request is rejected before product stock or the idempotency registry is changed.
- Completed same-key retries are checked before the current tax settings comparison. A sale that already committed therefore returns its original server result even if tax settings or product price later change.
- Payment allocations are preserved as the original per-method amounts, with physical `cash_received` kept separately so the server computes cash change correctly. The existing tax-aware `commit_pos_sale` RPC remains authoritative for payment records and ledger entries.
- Offline vouchers remain unsupported. The client rejects voucher redemption rather than turning voucher discounts into manual discounts.
- Disposable PostgreSQL full-RPC coverage now verifies tax-settings drift rejection without stock/idempotency side effects, completed retry after tax settings change, and a cash + JazzCash split tender with correct physical cash change.
- The test fixture applies the same POS tax foundation migrations as PR #264 before the offline replay migration. The mirrored migration files are identical integration dependencies; production migration rollout remains gated.



## Offline checkout release gate — explicit default-off feature flag — 2026-12-30

- Added `VITE_OFFLINE_POS_CHECKOUT_ENABLED` as an explicit opt-in. Missing/false values keep offline checkout disabled by default.
- When disabled, POS can still show the verified cached catalogue, but it cannot enqueue offline sales, show offline split-tender controls, or attempt background replay against an RPC that may not yet exist in production.
- Enable the flag only after the offline replay migration and Edge/database contract are deployed, security review is complete, and shop acceptance has passed. Do not enable the flag merely because the client build succeeds.
- This protects a future GitHub Pages deployment from exposing offline checkout before its matching server migration is live.


## Server replay contract implementation update — 2026-12-31

The earlier price-drift blocker in item 2 above is addressed in the **candidate-only** migration `supabase/migrations/20261230120000_offline_pos_reconciliation_rpc.sql`:

- `commit_offline_pos_sale` validates the stable payload, authenticated sales permission, branch membership, captured tax settings, active branch products, and every recorded expected unit price.
- It locks product rows in deterministic ID order before comparing prices, so a concurrent catalogue price edit cannot slip between validation and the delegated atomic online sale RPC.
- A changed price or tax setting rejects the new replay before stock or idempotency state is changed. A completed same-key/same-payload retry is returned through the existing atomic RPC before current-price/tax checks, preserving the original committed result.
- The existing `commit_pos_sale` remains authoritative for current stock, sale totals, discounts, receipts, ledger entries and idempotency. No client-side replay bypass was introduced.
- Remaining gates are unchanged: ordered real-baseline migration validation, authenticated browser replay/recovery acceptance, exact production schema/history reconciliation, and explicit owner approval. Offline checkout remains disabled by default; this candidate migration has not been applied to production.
