# Paid white-label branding — staged implementation

## Product behavior

- Free and trial businesses retain the standard Al Syed Business Suite branding.
- A business may use its own shop logo only when a trusted server-managed entitlement has `status = active`, `white_label_enabled = true`, and a valid date window.
- Branding is scoped to the business, so its branches share the same shop identity while other businesses remain isolated.
- If the entitlement is absent, inactive, expired, or cannot be loaded, the app falls back to Al Syed branding.
- Keep Al Syed Group / Al Syed Business Suite attribution in the invoice footer and platform-owned About, billing, security, and support surfaces.

## Implementation in PR #108

- Added `business_subscription_entitlements`; authenticated clients can read their own business entitlement but cannot insert, update, or delete entitlements.
- Added `business_branding` with RLS that restricts non-null logo references to business admins with an active paid entitlement. Business admins can clear an old reference after expiry.
- Added a public-read `business-logos` bucket with a 1 MiB limit. Authenticated clients have no direct INSERT policy for this bucket; every upload must pass through the `business-branding-logo` Edge Function. That function validates the signed-in user, business-admin permission and active paid entitlement, decodes the image with pinned `@imagemagick/magick-wasm@0.0.47`, checks the actual raster format/dimensions, and re-encodes it as PNG before service-role Storage upload. Authenticated cleanup remains limited to the admin's own business logo folder.
- Added Settings controls to preview, upload, replace, and remove a shop logo when the authoritative entitlement permits it.
- Added the paid shop logo to the authenticated workspace sidebar and invoice preview/print output. The invoice retains Al Syed Group attribution.
- Replacement uses a new random object name. Removal clears the database reference before best-effort object cleanup so a failed cleanup does not leave a broken customer-facing logo.
- PR: https://github.com/assyed159-lab/al-syed-business-suite/pull/108
- Branch: `feature/paid-white-label-branding-final`.

## Verification (2026-12-24)

- All 10 GitHub Actions checks on PR #108 completed successfully, including the application build and dedicated PostgreSQL 16 migration/RLS fixture.
- The disposable PostgreSQL workflow verifies entitlement write denial for browser roles, business-folder isolation, paid upload authorization, and expired-logo cleanup.
- PR #108 is still a draft and is not merged or deployed.
- The connected production Supabase project was audited read-only: it has no subscription/billing table and no Storage buckets. This migration has not been applied, and no live business data, subscription entitlement, payment configuration, or Storage bucket has been changed.
- The disposable PostgreSQL fixture is not a substitute for a real Supabase staging project and Storage API verification.

## Required before production rollout

1. Implement and review a trusted subscription activation/expiry workflow (verified payment webhook or owner-approved platform-admin service). Never let browser users grant themselves paid access.
2. Complete Edge Function verification in a real Supabase staging project, including WASM cold start, decoded image-format checks, malformed/polyglot image rejection, dimension limits, tenant authorization and Storage rollback. The current function re-encodes accepted raster images as PNG; verify metadata/profile handling before production.
3. Verify migration, RLS, Storage upload/read/delete behavior, and rollback in a real staging Supabase project.
4. Decide and implement pre-authentication login branding and any additional POS/customer-facing logo surfaces; these are not included in the current verified UI scope.
5. Complete final security review, backup/restore rehearsal, and owner authorization before applying the migration or enabling paid entitlements.

## Security notes

- The logo bucket is public-read because customer invoices may need to render a shop logo without an authenticated customer session. Store only public shop branding assets there; never store private documents. Object URLs may be accessed by anyone who knows the path.
- The bucket is non-listable to public visitors. Authenticated business admins can list/clean only their own business logo folder, including after entitlement expiry.
- No payment provider or trusted subscription activation workflow currently exists. A client-side plan selector or successful UI message must never be treated as proof of payment.
- GitHub Pages deployment does not apply Supabase migrations. Keep this PR review-only until all rollout gates above are satisfied.


## Trusted logo upload hardening — mainline candidate

- The separate mainline branch `security/paid-branding-sanitized-upload` ports the branding migration and adds `business-branding-logo` as the only upload path.
- The Storage migration intentionally removes authenticated INSERT access for the `business-logos` bucket. The Edge Function checks the caller's Auth session, `is_business_admin` for the supplied business, and the active server-managed white-label entitlement before processing.
- Image processing uses pinned `@imagemagick/magick-wasm@0.0.47` (WASM, not native Sharp), checks actual decoded PNG/JPEG/WebP format and a 2048px / 4MP limit, then re-encodes the result as PNG. Service-role access is confined to the Edge Function and is not exposed to the browser.
- The disposable PostgreSQL test explicitly attempts a direct authenticated upload while entitlement is active and expects denial. A separate Node contract test covers server-side authorization and image constraints; CI type-checks the Deno function.
- Required before production: configure the default Supabase secret key (preferred `SUPABASE_SECRET_KEYS`; legacy `SUPABASE_SERVICE_ROLE_KEY` is a compatibility fallback), publishable key (preferred `SUPABASE_PUBLISHABLE_KEYS`; legacy `SUPABASE_ANON_KEY` is a fallback), and allowed origins as Edge Function secrets, verify real Supabase staging behavior and malformed-image cases, review metadata/profile stripping, then obtain owner authorization for the migration/function deployment. No production migration, bucket, secret, entitlement or account was changed by this branch.

## Security review follow-up (2026-12-25)

- The Edge Function now performs the final `business_branding` upsert with the authenticated caller's JWT, not the service role. PostgreSQL RLS therefore rechecks current business-admin membership and active paid entitlement at the database write, after image decoding and Storage upload.
- A regression contract test asserts that the final upsert uses caller headers. If the final authorization check fails, the newly uploaded object is removed best-effort and no customer-facing logo reference is committed.
- This closes the authorization time-of-check/time-of-use gap for the database reference. It does not replace real Supabase staging verification of Storage rollback, WASM cold start, malformed/polyglot image handling, and metadata/profile stripping.
- The current PR remains draft and must not be merged or deployed until all staging and owner-authorization gates above are complete.

## Business-switch refresh regression

- The Settings page and App header now clear the previously selected shop's logo state and reload paid-branding eligibility whenever the active business context changes.
- Both surfaces version-guard overlapping requests so a slow response from the previous business cannot overwrite the newly selected shop's branding.
- Regression tests cover both context-change listeners, cleanup, stale-response guards, and immediate fallback while the new business branding is loading.
