# Paid white-label branding — staged implementation

## User-facing behavior

- Free and trial businesses keep the Al Syed Business Suite identity.
- A business with an active paid subscription and the server-managed `white_label_enabled` entitlement can use its own shop logo.
- Branding is business-scoped (all branches under that business share the shop identity); branch data remains isolated independently.
- If the entitlement is absent, inactive, or expired, the app must fall back to the Al Syed identity even if an old logo file remains.
- Preserve Al Syed Group attribution in About/footer/legal surfaces.

## Live environment audit (2026-12-24)

- The connected project has `business_settings`, but no subscription/plan/billing table.
- The connected Storage project currently has no buckets.
- `business_settings` currently contains only shop profile, currency, date, invoice-footer and receipt-message fields.
- Existing business membership/admin helpers are available and RLS is enabled on the existing business tables.
- There is no payment provider or subscription activation workflow in the current app. A successful payment must not be inferred from a client-side plan selector.

## Security foundation in this branch

Migration `202612240002_paid_white_label_branding.sql` introduces:
- A server-managed `business_subscription_entitlements` table. Authenticated clients can read only their own business entitlement; they cannot grant or modify entitlements.
- A `business_branding` row per business, with writes restricted by RLS to business admins with an active paid white-label entitlement.
- A public-read, non-listable `business-logos` bucket limited to PNG/JPEG/WebP and 1 MiB uploads.
- Storage upload/list/delete policies scoped to the business folder and active paid entitlement.

The logo is public once its URL is known because login pages and customer invoices may need to render it before authentication. Never store private documents in this bucket. Use opaque random filenames; do not expose a bucket listing to public visitors.

## Remaining work before feature completion

1. Add trusted server-side subscription activation/expiry management (payment webhook or platform-admin service) that writes entitlements. Do not expose entitlement writes to browser clients.
2. Add client helpers to load entitlement and business branding, upload validated images, replace/delete previous assets, and handle expired entitlements with the default-brand fallback.
3. Add a Settings UI section for logo preview/upload/remove that appears only when the authoritative entitlement allows it. Server RLS remains the enforcement boundary.
4. Apply the custom identity consistently to login, app navigation/dashboard, POS, invoices, and supported customer-facing outputs; keep Al Syed attribution in About/footer/legal.
5. Add tests for active/inactive/expired entitlement, unauthorized direct REST/Storage calls, cross-business path access, MIME/size restrictions, logo replacement, fallback behavior, and existing login/POS/invoice regression.
6. Run Supabase security/performance advisors and verify all policies in a staging project before production rollout.

## Rollout gate

This branch is review-only. Do not apply the migration to the live Supabase project or deploy a partially wired UI. Production rollout requires an owner-reviewed subscription activation path, staging RLS/Storage tests, and a restorable backup. GitHub Pages deployment alone does not apply Supabase migrations.

## Frontend wiring added in the draft branch

- Settings now checks the authoritative subscription entitlement and shows the shop logo upload/remove controls only when the active paid white-label entitlement is present. Uploads are restricted in the client to PNG/JPG/WEBP up to 1 MiB; database and Storage RLS remain the enforcement boundary.
- The authenticated workspace sidebar replaces the default Al Syed logo/text with the paid shop logo when the entitlement is active. If the entitlement is missing, expired, or unavailable, it safely falls back to Al Syed branding.
- Invoice preview and print/PDF output use the paid shop logo when available; the invoice footer retains Al Syed Group / Al Syed Business Suite attribution.
- Logo replacement uses a fresh random object name, preventing accidental overwrite of the previous object. Explicit removal deletes the current object and clears the business branding record.

## Verification still required

- The PR remains draft. The GitHub Actions workflow has not yet produced a run for the branch; local build/test could not be run from this execution environment.
- No staging Supabase project is connected, so the migration has not been executed or policy-tested.
- Login-screen branding before authentication is not wired yet; current branding is loaded after successful business login.
- Payment provider/webhook or secure platform-admin activation for paid subscriptions is not implemented. Until that exists, no account can self-activate this feature from the browser.


## Additional security review — expiry cleanup and public image validation

- The migration now permits a business admin to clear a stored logo reference after the paid entitlement expires. The expired logo object remains limited to that business's own `business-logos/<business-id>/logo/` folder for cleanup; other tenants' paths remain inaccessible.
- The Settings cleanup flow clears the customer-facing database reference first, then attempts Storage object cleanup. If object cleanup fails, the app falls back to Al Syed branding rather than rendering a broken image; an orphaned public logo object may remain for later cleanup.
- The browser upload validates declared MIME type and file size, and the bucket enforces its allowed MIME metadata and maximum size. This does **not** validate the actual file signature or re-encode the image. Before production, add a trusted server-side image sanitization/re-encoding path or an equivalent verified content-signature check; direct REST calls can bypass browser-only checks.
- A disposable PostgreSQL 16 workflow now applies the migration and exercises entitlement write denial, business-path isolation, paid upload, and expired-logo cleanup. It is a regression fixture, not a substitute for a real staging Supabase Storage project.
