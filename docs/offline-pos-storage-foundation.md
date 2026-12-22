# Offline POS storage foundation

Branch: `feature/offline-pos-storage-foundation`  
Base: `main`  
Scope: isolated storage foundation only; live POS checkout remains online-only.

## Implemented in this increment

- `src/offlinePosUtils.js` creates a versioned, branch-scoped offline sale envelope with a stable UUID, product IDs, quantities, unit prices, payment amounts/method, customer display details, timestamps, and explicit pending state.
- Validation rejects missing business/branch/user identity, empty carts, invalid quantities/prices/totals, unsupported payment methods, and malformed transaction IDs. Fractional quantities are supported for jewelry/weight-based sales; the item sum must match subtotal and total must equal subtotal minus discount to the nearest paisa.
- `src/offlinePosStorage.js` provides browser-native IndexedDB stores for branch snapshots and a durable sales outbox.
- Outbox APIs support enqueue, branch-scoped listing, status updates, and pending-count lookup. A sale can only be marked synced when a server sale ID and invoice number are supplied.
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
