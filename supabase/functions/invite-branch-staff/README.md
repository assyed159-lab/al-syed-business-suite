# Supabase Edge Function: invite-branch-staff

This function is source code only until it is deployed to the correct Supabase project and configured with secrets. GitHub Pages deployment does not deploy Edge Functions.

## Required project configuration

Set these function secrets in the target Supabase project:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — keep this only in Supabase server-side secrets. Never put it in Vite, GitHub Pages, browser code, or a public repository.
- `STAFF_INVITE_REDIRECT_URL` — optional; set to the approved app URL used for the invitation callback.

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
- Before production use, review CORS origins and replace the wildcard with the exact app origin, then run invitation, expired-token, non-admin, invalid-branch, duplicate-invite, and RLS tests.

**Status:** source committed; not deployed or verified against the live Supabase project. Do not use as an active invitation service until the prerequisites above are completed.
