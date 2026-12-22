# Offline POS readiness audit

Audit date: 2026-12-22  
Base: `main` at `ee12d7be563f4775118fb774ccc93d7b02fba2be`

## Verified current behavior

- The Vite PWA plugin precaches built JavaScript, CSS, HTML, SVG, PNG, ICO, and WOFF2 assets and provides an `index.html` navigation fallback. This supports reopening the installed/cached app shell offline; it does not cache live Supabase business data.
- `restoreSession()` keeps a previously stored Supabase session available when a network failure occurs. The cached session is marked `offline_cached`; online reconnect triggers session revalidation.
- The Dashboard explicitly switches to a local/offline fallback while offline. The UI warns that Supabase inventory and cloud features cannot be updated without internet.
- POS startup currently rejects offline mode with: `POS checkout ke liye active internet aur Supabase login zaroori hai. Local checkout band hai taa-ke stock mismatch na ho.`
- POS checkout also checks the online session before building the cloud transaction and refuses to save a local sale when offline.
- Online POS checkout uses the server-side `commit_pos_sale` RPC with a generated idempotency key. The cloud database remains authoritative for stock and invoice confirmation.
- The browser storage module uses localStorage and has a bounded recovery journal. No IndexedDB-backed POS outbox was found in the reviewed active files.
- `package.json` does not currently declare an IndexedDB helper library; browser-native IndexedDB can be evaluated without adding a dependency.

## Readiness decision

**Full offline POS is not implemented and must not be advertised or used for real sales during an outage.** The app shell and cached-session/offline-dashboard behavior are partial offline support only.

## Safe implementation sequence

1. Design and test a browser-native IndexedDB layer for branch-scoped cached catalog/customer data and a durable transaction outbox. Do not change the live checkout path yet.
2. Define a versioned offline sale envelope with immutable client-generated transaction UUID, business/branch/user identity, product IDs, quantities, prices/discount/payment details, creation timestamp, and schema version. Never persist passwords or service-role credentials.
3. Add a trusted server-side idempotent sync contract. Reuse/extend the existing transaction RPC only after verifying that it accepts a stable client idempotency UUID and safely validates the branch, membership, current product records, stock, and payment totals.
4. On reconnect, submit queued transactions one at a time using the same UUID. Mark each item synced only after the server confirms the matching sale/invoice. Retry transient network failures without changing the UUID.
5. Treat stale stock, deleted products, revoked access, expired vouchers, and branch changes as explicit conflicts requiring owner/staff resolution. Never silently discard or auto-approve a conflict.
6. Add UI indicators for offline mode, queued count, last successful sync, and per-sale conflict/error state.
7. Test reload/browser restart, airplane mode, intermittent network, duplicate clicks/retries, two devices selling the same remaining stock, session expiry/revocation, storage quota failures, and upgrade/migration behavior.
8. Keep online POS unchanged until all tests pass. Release offline checkout behind an explicit feature flag and staged acceptance test.

## Safety constraints

- Do not optimistically claim cloud stock was updated while offline.
- Do not generate a final cloud invoice number while offline; use a clearly marked provisional local receipt until server confirmation.
- Do not enable multi-device offline stock decrement without a conflict policy. The server must remain authoritative at sync time.
- Do not make production database or Edge Function changes without reviewed migrations, integration tests, and an approved rollout.
- Do not merge or deploy this audit as if it were the offline feature itself.

## Related existing work

- Separate draft PR #34 (inventory staff permissions) remains open and must not be merged/deployed until its server-side migration and Edge Function enforcement are completed.
