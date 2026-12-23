# Supabase Edge Function: invite-branch-staff

This function provisions a Supabase Auth invite and a business/branch staff membership. GitHub Pages deployment does not deploy Edge Functions.

## Required project configuration

Set these function secrets in the target Supabase project:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never put it in Vite, GitHub Pages, browser code, or a public repository.
- `APP_ALLOWED_ORIGINS` — comma-separated exact browser origins, for example `https://assyed159-lab.github.io`. Do not include URL paths or a trailing slash.
- `STAFF_INVITE_REDIRECT_URL` — optional approved app URL used for the invitation callback.

The function uses `APP_ALLOWED_ORIGINS` when configured; otherwise the current source defaults to `https://assyed159-lab.github.io`. Requests from origins outside the resulting exact allowlist are denied. Configure every legitimate production/staging origin explicitly.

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

The function validates the caller using Supabase Auth, checks `is_business_admin`, confirms the branch belongs to the business, verifies the branch is active and the business is linked to an Al Syed Group, sends an Auth email invitation, then provisions the business and branch staff memberships.

## Verified staff login contract

The previous note that staff login requires both a `business_members` and `business_group_members` row was incorrect and has been removed.

The current `src/supabase.js` login resolver intentionally supports branch staff separately from group owners/managers. A staff account must have:
- Exactly one `business_members` row with role `staff`.
- No `business_group_members` row (branch staff are not group managers).
- A business row with a non-null `group_id`.
- At least one active `branch_memberships` row attached to an active branch.

The applied migration `202612210042_staff_membership_provisioning` creates the business staff row and branch membership, and rejects provisioning onto an inactive branch. The current production Supabase project reports this migration as applied. The production Edge Function `invite-branch-staff` is active at version 3.

## Important rollout notes

- The function is not deployed by the GitHub Pages workflow.
- The deployed project must have the migrations that create `branches`, `branch_memberships`, and `assign_branch_staff_membership`.
- The deployed project's `is_business_admin(uuid)` RPC must be callable by authenticated users and must return a boolean.
- Configure the Auth allowed redirect URL and email provider before inviting staff.
- If Auth invitation succeeds but assignment fails, the function returns the invited user ID so an administrator can reconcile the pending invitation.
- The service-role key is never sent to the browser.
- CORS uses an exact origin allowlist (configured by `APP_ALLOWED_ORIGINS`, with the GitHub Pages origin as the current source default). This is browser-origin protection, not a replacement for authentication, authorization, or RLS.
- Before general shop rollout, run a controlled end-to-end test with a dedicated test account: invite, email acceptance, password setup, first login, active-branch access, inactive-branch denial, non-admin denial, duplicate invite handling, origin denial, and branch RLS.
- Do not use a real employee account for the first test; use an authorized test email and confirm the invitation email provider/redirect configuration first.

## Current validation gap

The live business for HS Jewelers and cosmetics is linked to an Al Syed Group and has one active branch. No active branch staff assignments were found during the read-only audit. The invitation prerequisites are therefore satisfied for that business, but a full email-acceptance and first-login test has not yet been performed.

The current production Edge Function version 3 checks that a branch belongs to the business, but it does not preflight `branches.is_active` or `businesses.group_id` before creating the Auth invite. The proposed change in PR #43 adds those checks first, preventing orphaned invitations for inactive branches or unlinked businesses. Do not deploy the PR change until its checks pass and the exact production function configuration/secrets have been reviewed.

**Status:** Existing function active in Supabase; identity contract and live prerequisites verified read-only. End-to-end staff invitation/login remains untested. Proposed preflight hardening is in PR #43 and is not deployed.
