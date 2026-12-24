# Offline POS storage foundation

Branch: `feature/offline-pos-storage-mainline`  
Base: `main` at `d1fef154a3d41ff0a34bb6744e5d63e7bff94d77`  
Scope: isolated storage foundation only; live POS checkout remains online-only.

## Implemented in this increment

- `src/offlinePosUtils.js` creates a versioned, branch-scoped offline sale envelope with a stable UUID, product IDs, quantities, unit prices, payment amounts/method, customer display details, timestamps, and explicit pending state.
- Validation rejects missing business/branch/user identity, empty carts, invalid quantities/prices/totals, unsupported payment methods, and malformed transaction IDs. Fractional quantities are supported for jewelry/weight-based sales; the item sum must match subtotal and total must equal subtotal minus discount to the nearest paisa.
- `src/offlinePosStorage.js` provides browser-native IndexedDB stores for branch snapshots and a durable sales outbox.
- Outbox APIs support enqueue, user/business/branch-scoped listing, status updates, and pending-count lookup. A sale can only be marked synced when a server sale ID and invoice number are supplied.
- Transient sync error classification is available for the future sync worker.
- Unit tests cover envelope creation, invalid inputs, and transient-vs-permanent error classification.
- Added `fake-indexeddb`-based integration tests for snapshot persistence, branch isolation, duplicate transaction IDs, outbox counts, attempt tracking, confirmed-sync requirements, and missing-record failures.

## Explicitly not implemented

- POS UI does not enqueue sales and does not allow offline checkout.
- No background or reconnect sync worker exists.
- No server RPC or database migration has been changed to accept/reconcile offline transactions.
- No optimistic cloud stock decrement or final invoice number is generated offline.
- IndexedDB browser integration tests and multi-device stock-conflict tests remain required.

## Safety / next steps

1. Run CI and inspect build/test results.
2. Run the IndexedDB integration tests in CI and add real-browser acceptance tests before wiring UI.
3. Cache authorized branch products/customers after a successful online fetch, with explicit freshness metadata and safe quota handling.
4. Review the existing `commit_pos_sale` RPC and add a stable client transaction UUID/idempotency contract through a reviewed migration before any queue replay.
5. Implement a sequential reconnect sync worker with explicit conflict states and no silent data loss.
6. Keep current online checkout untouched until staged acceptance tests pass.

This increment is a foundation, not a claim of full offline POS readiness.


## Server replay compatibility review

A source-level review found that the existing atomic POS RPC already has business-scoped idempotency and stock row locking, but it recalculates prices from the current catalog. This is not safe for queued offline sales when prices may change. The RPC also expects snake_case payload fields while the offline envelope is camelCase. See `docs/OFFLINE_POS_SERVER_REPLAY_REVIEW.md`. Offline replay remains disabled until a reviewed server contract handles price drift, stock conflicts, permissions, and stable idempotency.


## Local account isolation hardening (2026-12-24)

- IndexedDB schema version 2 adds a compound business/branch/user/status index.
- Branch snapshots now require and key by the authenticated user ID as well as business and branch.
- Outbox listing and pending counts require the same user/business/branch tuple; tests verify another user cannot list or read the first user's local records through these APIs.
- This is application-level local scoping, not encryption or a substitute for server authorization. Keep the APIs unwired until logout/account-switch handling, stale-cache controls, and real-browser tests are complete.

- Outbox status updates also require and verify the authenticated user/business/branch tuple; another user's record cannot be mutated by ID alone.
