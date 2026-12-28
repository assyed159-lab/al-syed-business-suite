# Staff authorization design

## Status

The repository now contains a partial, server-enforced module/action permission system. This design describes the current source state and remaining rollout gates; it does not claim that every migration or Edge Function is deployed to production. Do not treat browser-only PIN records as secure staff authentication.

## Identity and membership contract

Normal owners and business administrators resolve through their business and group memberships.

Branch staff intentionally use a separate resolver path when they have no group membership and all their business membership rows have role staff. The resolver requires:
- A selected business membership with role staff.
- A business record linked to a group.
- An active branch membership for that user in an active branch.

The invite-branch-staff Edge Function validates the active branch and business/group link, sends a Supabase Auth invitation, then calls the service-role assign_branch_staff_membership RPC. That RPC creates the business_members staff row and branch assignment; staff are not made group owners or managers.

On current main, an assignment failure after the invitation can leave an unassigned pending Auth identity. Draft PR #237 adds best-effort Auth identity deletion and a clear reconciliation error if deletion fails. Do not assume that draft Edge Function change is deployed.

## Permission document

The persisted branch permission object keeps legacy flat booleans alongside nested module/action objects. normalizeBranchPermissions accepts only known actions and literal true values; unknown keys and malformed values do not grant access. The SQL provisioning RPC validates its own allow-list and rejects malformed permission documents.

The canonical application catalogue is maintained in src/permissionUtils.js. The database helper has_branch_module_access checks business, branch, active membership and the exact action grant. Business-admin bypass is explicit.

## Current server-enforced areas

The current migration/test suite covers:
- Inventory module operations and stock adjustment.
- Sales creation/discount and return, refund-payout and exchange actions.
- Purchase creation, expense creation, supplier payment and customer payment.
- Cash Register viewing, cash-in/cash-out requests, approval and rejection.
- Reports viewing and export.

The application also mirrors selected grants in navigation and feature controls. That presentation layer is not authorization; direct REST/RPC calls must be denied by RLS or transactional RPC guards.

## Remaining coverage and release requirements

1. The permission catalogue contains more modules/actions than are currently enforced by the consolidated database migration. Complete and test module-specific enforcement before advertising all catalogue entries as secure staff permissions.
2. Store-credit issue/redeem authorization is handled in Draft PR #236; customer financial read visibility is handled in dependent Draft PR #241. Both remain outside the current production permission baseline until approved and deployed.
3. Voucher actions are implemented in Draft PR #240 with independent table RLS and POS redemption guard; they are not merged or production-deployed. Review stock-transfer, branch, staff, settings, backup and customer/supplier read permissions for explicit server-side checks.
4. Verify child-table and ledger RLS independently, including parent-branch matching.
5. Verify permission changes and privileged actions have an auditable server-derived actor and before/after record.
6. Test owner, business admin, branch admin, manager, staff, inactive assignment, revoked assignment, unrelated business and unassigned user through direct API/RPC calls.
7. Verify production migration history, deployed invitation Edge Function, allowed origins, redirect URL and real email delivery in an approved staging path before enabling production staff invitations.

## Activation rule

Do not remove the staff authorization warning or enable new production invitation/security behavior solely because client tests pass. Production activation requires exact deployed migration/function verification, direct API authorization tests, email delivery verification and explicit owner approval. SQL migrations in this repository are not applied automatically by GitHub Pages.
