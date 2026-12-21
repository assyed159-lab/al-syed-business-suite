# Device Licensing Security Review

**Date:** 2026-12-21  
**Branch:** `integration/subscription-licensing-review`  
**Scope:** Read-only review of device activation, session refresh, subscription expiry and write authorization.

## Confirmed behavior

- Each browser/PWA installation receives a random per-business device UUID stored in browser storage. This is an installation identifier, not hardware fingerprinting.
- Login calls `activate_business_device`; the database locks the business subscription row, checks trial/paid expiry, allows an already-active installation, and enforces the configured active-device limit for a new/reactivated installation.
- Only a business owner/admin can activate a new or previously deactivated device. Staff can reuse an already-active device.
- Owners/admins can deactivate other devices, including after subscription expiry. Renewal and backup/recovery surfaces remain available to an owner whose activation is blocked.
- App sessions refresh subscription and device activation state every 60 seconds while online.
- The new draft migration `20261221150000_server_device_session_enforcement.sql` issues short-lived server-generated device-session tokens and adds a database trigger guard to 32 business-owned tables, including the later-created `stock_transfers` table. The client carries the token in the existing `x-client-info` header so it can be read from PostgREST request context without introducing a new CORS header.

## Outstanding limitation — device revocation

The client-side installation ID remains a browser/PWA identifier, not a hardware fingerprint. The new server-session approach does not prove physical device identity and does not prevent a user who steals both the access token and device-session bearer token from replaying them before expiry. It does provide a server-side revocation point: deactivation revokes the device's issued sessions, and subsequent authenticated writes are denied by database triggers even if the UI remains open.

This implementation remains on the unmerged draft integration branch. The disposable PostgreSQL tests and all required CI checks have passed for code head `085063590d2b8d4fd66defb5ebc485394d3fb4d6`, but it is not production-active until the PR is explicitly approved and released. Trusted service-role jobs bypass the browser-session guard; any future user-facing Edge Function that writes operational business data with service-role credentials must separately validate the original user and active device session.

## Remaining hardening and release gates

1. CI verification is complete for code head `085063590d2b8d4fd66defb5ebc485394d3fb4d6` (15/15 check-runs passed); rerun the suite after any subsequent code changes.
2. Continue auditing new direct REST writes, SECURITY DEFINER RPCs and service-role Edge Functions so every user-facing operational write has an equivalent server-side check.
3. Preserve the current recovery boundary: owners must still be able to renew, deactivate old devices and export backups after expiry.
4. Treat device IDs as installation identifiers only. Hardware attestation or protection against a copied browser profile is not provided by this design.
5. Do not apply a production migration, deploy the Edge Function, merge PR #13 or change production settings without explicit owner approval.

## Verification and safety

The subscription/device PostgreSQL fixture covers device-cap enforcement, paid expiry, blocked reactivation of a previously licensed device, safe repeated deactivation, renewal after expiry, successful device reactivation after renewal, expired trial activation denial, grandfathered legacy businesses and direct `stock_transfers` writes without a valid device token. All eight required PR workflows and associated push-triggered jobs passed for the tested code head.

No production database, migration history, grants, RLS, business records, settings, merge or deployment was changed during this review.


## Periodic client-side revocation detection — initial implementation (2026-12-21; superseded)

- The app now re-reads the current browser/PWA installation's activation row every 60 seconds while online, alongside subscription refresh. If the row is missing or inactive, the current client session is marked blocked and the app's existing restricted-access screen is shown. If reactivated, the client restriction clears on the next successful check.
- Transient network errors do not falsely mark the device revoked; offline behavior remains unchanged. Legacy/grandfathered businesses without activation rows retain their existing access path.
- At this initial checkpoint, this was bounded-delay client-side detection only; direct REST/RPC writes were not yet bound to a device session. The server-enforced device-session section below supersedes that limitation for the 32 guarded business tables.


## Server-enforced device sessions — draft implementation (2026-12-21)

- Migration `20261221150000_server_device_session_enforcement.sql` creates a private `business_device_sessions` table. Only a SHA-256 hash of a random 256-bit token is stored; the raw token is returned once to the authenticated client and expires after 10 minutes.
- Session issuance requires an authenticated business member, an active trial/paid subscription, and an already-active device activation. It cannot reactivate a device. The staff invitation Edge Function validates the session and then repeats the check atomically at the service-role membership-write boundary to avoid a deactivation race.
- The browser sends the opaque token in the existing Supabase `x-client-info` request header. PostgREST exposes lower-cased request headers through `current_setting('request.headers', true)`; the database trigger hashes the token and checks the exact user, business, device activation, expiry and revocation state.
- The trigger is attached to 32 business-owned operational tables, including `stock_transfers`, which was created after the earlier subscription-entitlement migration. It covers direct REST writes and writes performed by SECURITY DEFINER RPCs that cause row triggers to fire. It locks the active activation row and token row in the same order used by deactivation, so revocation serializes against concurrent writes.
- Device deactivation marks all sessions for that business/device revoked. Sign-out revokes all tokens for that user on the current installation; if the network is unavailable, the 10-minute server expiry remains the fallback. Reactivation requires a fresh session token; previous tokens remain invalid.
- Grandfathered businesses without a subscription row retain their compatibility path. Subscription renewal, device management, backup/recovery and trusted service-role operations are intentionally outside the browser-session trigger.
- Client refresh checks activation and validates the current server token every 60 seconds, refreshing it before expiry. The app also refreshes on window focus and when the document becomes visible. This catches an admin reactivation after a prior revocation and obtains a new token; transient network failures do not falsely revoke the cached session, while an expired/revoked token fails closed on the next online business write.
- Security boundary: this is a revocable bearer session bound to the account/business/installation record, not hardware-backed attestation. Token theft/XSS remains a risk. Service-role write paths must never trust caller-supplied business/device identifiers without validating the original user.
- CI verification passed for exact code head `085063590d2b8d4fd66defb5ebc485394d3fb4d6`: 15/15 check-runs successful, zero failures. The new migration was applied only to disposable CI PostgreSQL fixtures. Do not apply it to production or describe it as live until the owner approves the release.
