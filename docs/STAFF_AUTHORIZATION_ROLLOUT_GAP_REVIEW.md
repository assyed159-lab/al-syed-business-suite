# Staff authorization rollout gap review

Review date: 2026-12-28
Status: source audit of the current repository. This document does not assert that the latest repository migrations or Edge Functions are deployed to production.

## Current identity and invitation contract

- Normal owners and business administrators continue through the normal business/group membership resolver.
- Branch staff have a deliberate compatibility path in src/supabase.js. When the Auth user has no group membership and every business membership has role staff, login resolves the selected business only if it has a group_id and the user has an active branch assignment in an active branch.
- The invite-branch-staff Edge Function checks that the target branch is active and the business is linked to an Al Syed Group before sending an Auth invitation.
- The assign_branch_staff_membership service-role RPC provisions the business_members row with role staff and the selected branch_memberships row. It does not promote the invitee to a group owner or manager.
- Current main still has a failure-recovery gap: if the Auth invitation succeeds but the membership RPC fails, the pending Auth identity may remain without an assignment. Draft PR #237 adds best-effort deletion of that newly invited Auth identity and explicit reporting if cleanup fails. That change is not production-deployed.

## Current permission document and enforcement

src/permissionUtils.js defines the module/action catalogue. normalizeBranchPermissions preserves the legacy top-level view/create/edit/delete booleans and adds known module objects. Only literal boolean true is accepted; missing, malformed, numeric, string and unknown grants fail closed.

The current staff assignment and invitation paths carry the nested module objects. Migration 20261223110000_consolidated_staff_module_permissions.sql updates the service-role provisioning RPC to validate the supported module allow-list and persists only known boolean actions. The database helper has_branch_module_access checks the active branch membership, business/branch scope and exact module/action grant; business-admin bypass is explicit.

Repository migrations and tests provide server-side enforcement for these operational areas:
- Inventory module actions, including stock adjustment.
- Sales create/discount and return/refund-payout/exchange lifecycle actions.
- Purchase creation, expenses, supplier payments and customer payments.
- Cash Register view, cash-in/cash-out requests, approval and rejection.
- Reports view and export.

The canonical JavaScript catalogue is broader than the database-enforced module set. Do not assume every catalogue entry is already a production permission. Store-credit issue/redeem permissions are tracked separately in Draft PR #236. Voucher action enforcement has now been implemented in Draft PR #240 and verified in disposable PostgreSQL: separate view/create/edit/delete RLS and a vouchers.redeem guard in POS checkout. It is not merged or production-deployed, so current main remains admin-only for voucher management. Customer financial read visibility is implemented in dependent Draft PR #241 (stacked on #236): it adds customers.view_financials, RLS on store-credit balances/transactions and UI/export redaction. It is tested but not merged or production-deployed. Stock transfers, branches, staff administration, settings, backup and some customer/supplier read actions still need a module-by-module database coverage review before they are represented as fully enforced staff grants.

## UI versus security boundary

- App.jsx loads the selected branch's permissions and uses them to gate Reports navigation and selected financial actions.
- Feature screens such as Cash Register also hide controls when their exact grants are absent.
- The fixed staffPages navigation list remains a presentation convenience; it is not a security boundary.
- RLS and transactional RPC checks remain authoritative. Hiding a menu item or button never substitutes for server authorization.
- UserManagement retains a warning that legacy browser-only username/PIN records are not cloud staff accounts. Real staff access uses Supabase Auth email invitations.

## Remaining rollout gates

1. Verify the exact production migration history and confirm the consolidated permission migration is present before relying on its policies.
2. Verify the deployed invite-branch-staff Edge Function version, allowed application origins, invitation redirect URL and Auth email delivery.
3. Port and validate the PR #237 invitation rollback fix before production function deployment.
4. PR #240 adds direct PostgreSQL RLS/RPC positive and negative tests for voucher view/create/edit/delete/redeem. Keep these checks in the migration workflow and verify them against the ordered production schema before rollout.
5. Add or confirm direct API negative tests for each remaining module, branch mismatch, inactive assignment, revoked assignment, manager/staff role boundaries and unauthorized financial reads.
6. Review auditability of permission changes, invitation attempts, activation/deactivation and privileged actions; actor identity must come from the verified server session.
7. Verify child-table and ledger branch isolation alongside their parent RPCs. Do not infer child-table security from parent-table RLS alone.
8. Use isolated disposable PostgreSQL tests for migration logic. No paid Supabase branch is authorized; production rollout still requires owner approval and an approved staging strategy.

## Explicitly not done

- No live Supabase schema, staff assignment or Auth user was changed during this source audit.
- No staff invitation was sent.
- No local PIN account was migrated or deleted by this review.
- No production Edge Function, RLS policy or migration was deployed by this documentation update.
