# Offline POS readiness audit

Audit date: 2026-12-24  
Audited base: `main` at `9f6f5bb8a97aa8e9d6c62cec62a2eaed2d8a6510`

## Verified current behavior

- The Vite PWA configuration precaches the app shell and static assets and provides an `index.html` navigation fallback. This supports reopening the installed/cached app shell; it does not make live Supabase business data available offline.
- Session restoration can retain a previously cached session during a network failure. On reconnect, the app revalidates the session with Supabase.
- The Dashboard has a local/offline fallback and warns that cloud inventory and other cloud features cannot be updated without internet.
- POS startup requires an online Supabase session and active branch. Checkout checks the online session again and refuses to save a local sale while offline.
- Online POS checkout remains authoritative through the server-side `commit_pos_sale` RPC and a stable idempotency key for retries.
- Browser-native IndexedDB infrastructure now exists in `src/offlinePosStorage.js` (database version 2), with branch snapshot and sales outbox stores. Offline POS snapshots persist an explicit POS-only product allowlist (ID, name, sale price, quantity, code, barcode, SKU, category) rather than the full `select=*` cloud product row, preventing purchase cost, supplier and internal metadata from being copied into offline browser storage. It exposes snapshot save/read, outbox enqueue/list/status update, scoped cache cleanup, and pending-count operations.
- The active POS screen currently imports the outbox listing and manual recovery-export functions. The isolated replay runner in `src/offlinePosSync.js` now has focused tests for tenant/branch/user identity, stable idempotency keys, retryable network failures, permanent price/stock conflicts, and identity changes during the replay hand-off. It does not yet enqueue a sale, load a cached branch snapshot for POS operation, or replay queued sales to the cloud.
- The POS can show previously stored unconfirmed offline sales and download a validated, versioned recovery JSON. Recovery export format v2 preserves tax settings, taxable base, tax amount, tender allocations and physical cash/change evidence. Automatic upload, replay, and deletion are disabled. PR #88 strengthened recovery-export envelope validation and is already merged/deployed.

## Readiness decision

**Full offline POS is not implemented and must not be advertised or used for real sales during an outage.** The PWA shell, cached-session/dashboard fallback, IndexedDB storage primitives, and manual recovery export are partial infrastructure only. Normal online POS checkout remains the supported sales path.

## Safe implementation sequence

1. Add focused IndexedDB tests for schema upgrades, business/branch/user isolation, interrupted transactions, browser restart, quota errors, and preservation of unsynced records.
2. Design a cached catalog/customer snapshot refresh policy with a visible cache timestamp and explicit stale-data warning. Do not treat a snapshot as authoritative stock.
3. Define the offline sale envelope and confirm every required field is captured from the POS without trusting browser-supplied totals during server replay.
4. Review the existing `commit_pos_sale` idempotency contract and design a trusted server-side sync path that revalidates membership, branch, product state, stock, voucher expiry, and payment totals.
5. Add an explicit conflict workflow for stale stock, deleted products, revoked access, expired vouchers, and branch changes. Never silently discard or auto-approve a conflict.
6. Add queue count, last-sync time, per-sale status, and clear retry feedback. Reuse the original immutable transaction UUID for every retry.
7. Test duplicate clicks, request timeouts after server commit, airplane mode, intermittent connectivity, concurrent devices selling the last stock, session expiry/revocation, storage quota failures, and app upgrades.
8. Keep the current online checkout path unchanged until the offline flow passes all integration and acceptance tests. Release offline checkout behind a controlled feature flag and staged shop acceptance.

## Safety constraints

- Never show a cloud-confirmed invoice or claim cloud stock changed before the server confirms the sale.
- Never silently delete pending, syncing, conflict, or unknown non-synced outbox records.
- Do not allow offline multi-device stock decrement without a server-authoritative conflict policy.
- Do not store passwords, access tokens, refresh tokens, or service-role credentials in offline snapshots or outbox records.
- Do not make production database or Edge Function changes without reviewed migrations, integration tests, backup/rollback planning, and owner approval.
- Do not treat this audit or the existing IndexedDB primitives as a completed offline checkout feature.
