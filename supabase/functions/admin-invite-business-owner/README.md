# Admin invite business owner (draft)

This function is a server-side invitation boundary for the future Super Admin workspace.

## Security contract

- Accepts POST only from the configured `APP_ALLOWED_ORIGINS` allowlist.
- Validates the bearer token with Supabase Auth `getUser`; it does not trust decoded browser claims.
- Authorizes only the server-issued `app_metadata.platform_admin === true` claim. `user_metadata`, request JSON, and local UI state are never authorization sources.
- Keeps the service-role key exclusively in the Edge Function environment.
- Calls a service-role-only PostgreSQL guard that atomically limits each platform admin to 10 invitations/hour and each normalized target email to 3 attempts/24 hours; stores only admin UUID, one-way email hash, and timestamp for audit.
- Creates an Auth invitation with owner/business onboarding metadata. The database migration in the same draft PR must provision the tenant only after email confirmation and assign owner/admin roles server-side.
- Does not accept a role, trial length, subscription status, expiry, device count, or payment status from the caller.
- Does not activate paid/manual-cash subscriptions. It only sends an owner invitation that, after confirmation, follows the migration's 14-day trial path.

## Required environment

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (Edge Function secret only; never frontend)
- `APP_ALLOWED_ORIGINS`
- Optional `OWNER_INVITE_REDIRECT_URL`, which must be on the Supabase Auth redirect allowlist.

## Release gates

This is draft code, not deployed. Before enabling it, verify the new server-side rate-limit migration against the exact production schema and verify Auth invite/confirmation behavior against a disposable project using the exact production migration chain, provision the trusted `app_metadata.platform_admin` claim through an owner-controlled process, and wire a Super Admin UI with no client-side admin credential. Manual paid cash registration, payment approval, subscription expiry enforcement, and device licensing remain separate unfinished work. Do not deploy this function or apply the migration to production without explicit owner approval.
