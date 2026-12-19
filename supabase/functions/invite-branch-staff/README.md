# Supabase Edge Function: invite-branch-staff

This function is source code only until deployed to the correct Supabase project and configured with secrets. GitHub Pages deployment does not deploy Edge Functions.

## Required project configuration

Set these function secrets in the target Supabase project:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never put it in Vite, GitHub Pages, browser code, or a public repository.
- `APP_ALLOWED_ORIGINS` — comma-separated exact browser origins, for example `https://assyed159-lab.github.io`. Do not include URL paths or a trailing slash.
- `STAFF_INVITE_REDIRECT_URL` — optional approved app URL used for the invitation callback.

The function fails closed if `APP_ALLOWED_ORIGINS` is missing or the request Origin is not an exact match. Add every legitimate production/staging origin explicitly.

Deploy from a trusted development environment with the Supabase CLI after linking the intended project:

```sh
supabase functions deploy invite-branch-staff
supabase secrets set --env-file .env.functions
```

The `.env.functions` file must not be committed. It must contain the secrets listed above.

## Request contract

Authenticated business admin sends a POST request with a valid Supabase access token and JSON body:

```json
{
  "email": "staff@example.com",
  "businessId": "BUSINESS_UUID",
  "branchId": "BRANCH_UUID",
  "role": "staff",
  "permissions": {
    "view": true,
    "create": false,
    "edit": false,
    "delete": false
  }
}
```

The function validates the caller using Supabase Auth, checks `is_business_admin`, confirms the branch belongs to the business, sends an Auth email invitation, then upserts the branch assignment.

## Important rollout notes

- The function is not deployed by the GitHub Pages workflow.
- The existing database migrations 002 and 003 must be applied first; the `branches` and `branch_memberships` tables must exist.
- The deployed project's `is_business_admin(uuid)` RPC must be callable by authenticated users and must return a boolean.
- Configure the Auth allowed redirect URL and email provider before inviting staff.
- If Auth invitation succeeds but assignment upsert fails, the function returns the invited user ID so an admin can reconcile the pending invitation.
- The service-role key is never sent to the browser.
- CORS now uses an exact `APP_ALLOWED_ORIGINS` allowlist and denies requests if it is unset or does not match. This is browser-origin protection, not a replacement for authentication, authorization, or RLS.
- Before production use, run invitation, expired-token, non-admin, invalid-branch, duplicate-invite, origin-denial, and RLS tests.

## Known blocker

The current application login requires both `business_members` and `business_group_members` rows, while this function currently creates only a Supabase Auth user and `branch_memberships` assignment. Do not deploy or use this invitation flow for real staff until the live table schema, triggers, and identity contract have been inspected and reconciled. Use `supabase/diagnostics/inspect_staff_membership_contract.sql` as a read-only inspection aid.

**Status:** source hardened in GitHub; not deployed or verified against the live Supabase project.
