# Admin invite business owner (draft)

This function is part of the combined owner / Platform Admin release stack. It is **not deployed** to production.

## Security contract

- Accepts POST only from the configured `APP_ALLOWED_ORIGINS` allowlist.
- Validates the bearer token with Supabase Auth `getUser`; it does not trust decoded browser claims.
- Authorizes only the server-issued `app_metadata.platform_admin === true` claim. `user_metadata`, request JSON, and local UI state are never authorization sources.
- Keeps the service-role key exclusively in the Edge Function environment.
- Calls the service-role-only PostgreSQL guard that atomically limits each platform admin to 10 invitations/hour and each normalized target email to 3 attempts/24 hours; stores only admin UUID, one-way email hash, and timestamp for audit.
- Creates an Auth invitation with owner/business onboarding metadata. The database migration in the same release provisions the tenant only after email confirmation and assigns owner/admin roles server-side.
- Does not accept a role, trial length, subscription status, expiry, device count, or payment status from the caller.
- Invitation acceptance provisions the standard 14-day trial. Cash/manual registration of an already-confirmed owner is handled separately by `admin-provision-existing-business-owner`; recording/approving a manual payment is handled by `admin-activate-business-subscription`.

## Required environment

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are standard server-side Supabase Edge Function environment values. Never expose the service-role key to the frontend.
- `APP_ALLOWED_ORIGINS`: comma-separated allowed web origins (for current GitHub Pages deployment: `https://assyed159-lab.github.io`; origin only, no path).
- `OWNER_INVITE_REDIRECT_URL`: optional invitation return URL; set it to the exact app entry URL and add that URL to the Supabase Auth Redirect URLs allowlist.

## Release gates

This is draft code, not deployed. The combined PR contains the ordered database migrations for owner registration/trial, invitation rate limiting, manual subscription payment approval, entitlements, device licensing and Platform Admin controls. The complete 15-migration chain has passed sequential disposable PostgreSQL integration testing.

Before production enablement:
1. Complete the owner-controlled Auth Site URL, Redirect URLs and email-delivery checks.
2. Bootstrap the first trusted `app_metadata.platform_admin` claim using the owner-controlled procedure in `supabase/docs/PLATFORM_ADMIN_BOOTSTRAP.md`.
3. Obtain explicit owner approval for the protected coordinated migration, Edge Function and web-app rollout.
4. Verify invitation confirmation, trial provisioning, manual existing-owner registration, payment approval, suspension/reactivation, device licensing and real staff/shop acceptance.

Do not deploy this function or apply the candidate migration stack to production without explicit owner authorization. Do not activate a paid email provider or upgrade any service without separate approval.
