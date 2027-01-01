# Business device licensing (draft)

This function is part of the draft owner/subscription release stack. It is not deployed.

## Required server secret

Set `DEVICE_TOKEN_SECRET` in Supabase Edge Function secrets before deploying this function. It must be a random value with at least 32 characters. Generate a value locally (for example, `openssl rand -hex 32`) and store it only in the Supabase project secret manager. Never place it in Vite variables, browser code, GitHub Pages, or a committed file.

The endpoint derives a stable HMAC-SHA-256 token from the server secret plus business, installation and authenticated-user IDs. PostgreSQL stores only a SHA-256 hash of that token. A secret rotation requires users to sign in again so active installations can be re-tokenized.

## Release order

1. Validate the complete ordered migration chain in an isolated disposable/staging database, including `20261230170000_business_device_licensing.sql` and `20261230180000_business_device_session_tokens.sql`.
2. Configure `DEVICE_TOKEN_SECRET` in Supabase Edge Function secrets.
3. Deploy `business-device-license` only after its migration dependencies are live.
4. Deploy the matching web app build so sign-in enrolls the browser and all cloud REST writes send the token proof through the CORS-approved `x-client-info` header.
5. Verify owner activation, staff reuse, device-limit rejection, expiry recovery, token mismatch rejection and revocation in an isolated environment before owner approval for production.

## Security model and limits

- The browser stores a random installation ID and the derived token per business. The raw token is not stored in PostgreSQL.
- Device IDs identify browser/PWA installations, not physical hardware. Clearing browser storage or using a new browser profile creates a new installation ID; this is not hardware fingerprinting or tamper-proof DRM.
- New device slots require a business owner/admin and an active trial/paid entitlement. Staff can reuse an already activated slot but cannot claim a new slot.
- Revoking a device disables its activation slot and invalidates its token. The revoked installation cannot silently reactivate using the same installation ID.
- An already activated device can still sign in after subscription expiry for billing/recovery; the database entitlement trigger continues to block operational writes.
- The service-role key remains server-side. Browser roles cannot read or mutate the token table.
