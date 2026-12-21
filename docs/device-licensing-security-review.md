# Device Licensing Security Review

**Date:** 2026-12-21  
**Branch:** `integration/subscription-licensing-review`  
**Scope:** Read-only review of device activation, session refresh, subscription expiry and write authorization.

## Confirmed behavior

- Each browser/PWA installation receives a random per-business device UUID stored in browser storage. This is an installation identifier, not hardware fingerprinting.
- Login calls `activate_business_device`; the database locks the business subscription row, checks trial/paid expiry, allows an already-active installation, and enforces the configured active-device limit for a new/reactivated installation.
- Only a business owner/admin can activate a new or previously deactivated device. Staff can reuse an already-active device.
- Owners/admins can deactivate other devices, including after subscription expiry. Renewal and backup/recovery surfaces remain available to an owner whose activation is blocked.
- App sessions periodically refresh subscription status. The periodic refresh currently does not re-check the current device activation.
- Business write RPCs and entitlement triggers enforce membership/branch permissions and subscription state, but do not currently bind each write to the active device UUID.

## Outstanding limitation — device revocation

Deactivating a device does not immediately revoke an already-authenticated session. That browser may continue using its existing session until it signs out, re-authenticates, or its session otherwise expires. The current client-side installation ID is not a cryptographically trusted claim in the Supabase access token, and it is not passed to every business write boundary.

Therefore, current device licensing is an activation/slot control at login, not strong per-request device enforcement. Do not describe it as immediate session revocation or tamper-resistant hardware binding.

## Safe next design

1. Decide the intended revocation behavior: immediate denial of all subsequent writes, or client-side detection within a defined refresh interval.
2. Design a server-verifiable device-session binding. Do not trust a raw browser-supplied device UUID by itself as proof of device identity.
3. Cover every direct REST write, SECURITY DEFINER RPC and Edge Function/service-role path, while preserving owner renewal, device deactivation, backup export and recovery access after expiry.
4. Add disposable PostgreSQL tests for revoked active sessions, expired trial and paid plans, concurrent device-slot activation, same-device retries, device replacement, staff reuse, owner recovery and service-role exceptions.
5. Do not apply a production migration or change production settings without explicit owner approval.

## Verification and safety

The subscription/device PostgreSQL fixture now covers device-cap enforcement, paid expiry, blocked reactivation of a previously licensed device, safe repeated deactivation, renewal after expiry, successful device reactivation after renewal, expired trial activation denial and grandfathered legacy businesses. All eight required PR workflows passed for the latest acceptance-test head recorded in `PROJECT_STATUS.md`.

No production database, migration history, grants, RLS, business records, settings, merge or deployment was changed during this review.


## Periodic client-side revocation detection (2026-12-21)

- The app now re-reads the current browser/PWA installation's activation row every 60 seconds while online, alongside subscription refresh. If the row is missing or inactive, the current client session is marked blocked and the app's existing restricted-access screen is shown. If reactivated, the client restriction clears on the next successful check.
- Transient network errors do not falsely mark the device revoked; offline behavior remains unchanged. Legacy/grandfathered businesses without activation rows retain their existing access path.
- This is bounded-delay client-side detection, not immediate revocation and not server-enforced device binding. A user with a still-valid access token may bypass client UI; direct REST/RPC writes are not yet cryptographically bound to an active device session. Do not claim strong device revocation until all write paths enforce a server-verifiable device session.
