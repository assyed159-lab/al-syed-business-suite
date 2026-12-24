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
- Added a public-read, non-listable `business-logos` Storage bucket with PNG/JPEG/WebP metadata restrictions and a 1 MiB limit. Upload and cleanup policies are scoped to the business's own `<business-id>/logo/` folder.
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
2. Add trusted server-side image signature validation and image re-encoding/sanitization. Browser MIME checks and Storage metadata restrictions alone can be bypassed by direct REST uploads. Reject SVG/HTML and active content.
3. Verify migration, RLS, Storage upload/read/delete behavior, and rollback in a real staging Supabase project.
4. Decide and implement pre-authentication login branding and any additional POS/customer-facing logo surfaces; these are not included in the current verified UI scope.
5. Complete final security review, backup/restore rehearsal, and owner authorization before applying the migration or enabling paid entitlements.

## Security notes

- The logo bucket is public-read because customer invoices may need to render a shop logo without an authenticated customer session. Store only public shop branding assets there; never store private documents. Object URLs may be accessed by anyone who knows the path.
- The bucket is non-listable to public visitors. Authenticated business admins can list/clean only their own business logo folder, including after entitlement expiry.
- No payment provider or trusted subscription activation workflow currently exists. A client-side plan selector or successful UI message must never be treated as proof of payment.
- GitHub Pages deployment does not apply Supabase migrations. Keep this PR review-only until all rollout gates above are satisfied.
