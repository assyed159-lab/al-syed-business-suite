# Staff invitation and sign-in compatibility: verified blocker report

## Verified source contract

The current email/password login calls `signInWithEmail` and then resolves an application profile in `src/supabase.js::getAuthorizedMembership`.

That resolver currently requires:

- Exactly one `business_members` row for the Auth user.
- Exactly one `business_group_members` row for the Auth user.
- A matching `businesses` row whose `group_id` agrees with the group membership.

If either membership query returns zero or multiple rows, login rejects the account before the app session is established.

## Verified invitation behavior

The current Edge Function `supabase/functions/invite-branch-staff/index.ts`:

1. Authenticates the caller's bearer token.
2. Calls `is_business_admin(p_business_id)`.
3. Confirms the selected branch belongs to the business.
4. Sends an Auth email invitation.
5. Upserts a `branch_memberships` row.

It does not create `business_members` or `business_group_members` rows. Therefore, an invited Auth user may have a branch assignment but still fail the application's current login profile resolver. This is a real source-level contract mismatch, not a confirmed live-project failure; the live Supabase schema and triggers have not been inspected.

## Why an immediate code patch would be unsafe

The repository migrations establish `branch_memberships` and branch membership policies, but they do not define the full schemas or insert requirements for `business_members` and `business_group_members`. The repository's login code reads those tables but does not establish their complete column constraints, role semantics, triggers, or group-owner rules.

Writing guessed membership rows from the Edge Function could:
- assign an invited user to the wrong group or business;
- bypass a required invitation/approval workflow;
- create an invalid or duplicate membership;
- break existing owner/group invariants;
- grant access broader than the intended branch.

The current invitation function also sends the email before writing the branch assignment. If the upsert fails, the user receives an invitation without a completed branch assignment; the function returns the user ID for manual reconciliation.

## Required safe resolution

Preferred architecture:

1. Inspect the actual target project's definitions for `businesses`, `business_members`, `business_group_members`, `branches`, `branch_memberships`, and relevant triggers/functions.
2. Define the canonical relationship rule: whether every staff user must be a business member and group member, or whether the login resolver should instead authorize through active branch membership while retaining the owner/group path.
3. Implement a single trusted server-side invitation operation that validates the caller, creates/links the Auth identity, writes all required memberships and branch grants consistently, and records an idempotent invitation state.
4. Prefer an invitation lifecycle with pending/accepted/revoked status. Do not grant operational access until the Auth identity is verified and the intended membership contract is satisfied.
5. Ensure failed invitation processing can be retried without duplicate memberships or duplicate grants.
6. Restrict CORS to the actual deployed app origin(s), configure the Auth redirect allowlist, and keep service-role credentials only in Supabase Edge Function secrets.
7. Test with separate owner, invited-but-not-accepted, accepted staff, revoked staff, unrelated user, and multi-business identities.
8. Only then expose email invitations in the owner UI and remove the warning about local PINs after the old local-PIN path is retired.

## Current rollout decision

- Do not send staff invitations from the production app yet.
- Do not claim local PINs or the generic browser permission editor are secure.
- Do not modify the login resolver or write guessed membership rows until the live schema and relationship contract are verified.
- No live Supabase changes have been made by this report.

This report is an implementation gate to prevent a superficial fix that could lock out the owner or grant cross-business access.
