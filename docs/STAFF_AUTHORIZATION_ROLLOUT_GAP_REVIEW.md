# Staff authorization rollout gap review

Review date: 2026-12-18
Status: source audit and rollout plan only. No live Supabase schema or staff data was queried or changed.

## Confirmed source behavior

### Login identity

`src/supabase.js::getAuthorizedMembership` requires exactly one `business_members` row and exactly one `business_group_members` row for the Auth user, then checks that the business `group_id` matches the group membership. A branch assignment alone does not satisfy login.

### Branch permission storage

`src/UserManagement.jsx` cloud assignment UI saves an existing Auth UUID, a role, and a permissions object through `saveBranchMembership`.

`src/supabase.js::saveBranchMembership` currently normalizes the permission object to exactly four flat boolean keys:

- `view`
- `create`
- `edit`
- `delete`

It drops every other key. The SQL helper `has_branch_access(business_id, branch_id, permission)` checks a single top-level key and accepts only the literal JSON text `true`. This is consistent with the flat four-key shape, but it cannot express separate module permissions such as `sales.refund` or `inventory.adjust_stock`.

### Navigation is not enforcement

`src/App.jsx` determines admin status from the session role. Non-admin users receive a fixed `staffPages` menu. This is UI navigation filtering, not a module/action authorization check. It does not consult the branch assignment's permissions. A hidden page or button is not a security boundary.

### Local PIN users

`src/UserManagement.jsx` also retains a browser-local username/PIN workflow stored in `localStorage`. This is not Supabase Auth, is not verified by the database, and cannot enforce cross-device permissions. It must not be treated as production staff authentication.

### Invitation flow

The existing Edge Function creates an Auth invitation and a `branch_memberships` row, but current login requires business and group membership rows too. The function therefore remains blocked from production rollout until the canonical provisioning relationship is confirmed and created consistently. The function sends the email before the branch assignment upsert; an assignment failure can leave an invitation requiring manual reconciliation.

### Existing RLS

The current operational RLS migration applies the generic flat action permissions to selected parent tables. It does not establish the desired nested module/action policy system. Child table branch isolation, transactional RPC authorization, and invitation/login compatibility remain separate rollout gates.

## Main incompatibility to avoid

Do not simply change the UI to send nested permission JSON. The current `saveBranchMembership` function strips nested keys, and the current SQL helper expects a flat permission name. A partial frontend-only conversion could create assignments that look configured in the UI but do not grant the intended database permissions.

Do not replace the existing helper or RLS policies with guessed nested JSON expressions before live schema and deployed policy behavior are verified.

## Recommended target permission model

Store explicit module/action grants, for example:

```json
{
  "sales": {
    "view": true,
    "create": true,
    "collect_payment": true,
    "discount": false,
    "create_return": false,
    "confirm_refund_payout": false,
    "create_exchange": false
  },
  "inventory": {
    "view": true,
    "create": true,
    "edit": false,
    "delete": false,
    "adjust_stock": false
  },
  "purchases": {
    "view": true,
    "create": false,
    "record_supplier_payment": false
  },
  "customers": {
    "view": true,
    "view_financials": false,
    "edit": false,
    "issue_store_credit": false,
    "redeem_store_credit": false
  },
  "cash_register": {
    "view": false,
    "request_cash_in": false,
    "request_cash_out": false,
    "approve": false,
    "reject": false
  }
}
```

This is an illustrative target, not the current accepted schema. Final keys must be defined once and shared by the UI, SQL helper, RPCs, RLS policies, audit logs and tests. Missing keys must deny access. Business admin bypass must be explicit and tested.

## Safe staged migration

1. Run `inspect_staff_membership_contract.sql` and `inspect_staff_permission_data.sql` against the actual Supabase project. Save outputs securely; never share Auth IDs or emails publicly.
2. Confirm whether each assigned user has exactly one valid business membership and exactly one matching group membership under the actual business/group relationship.
3. Decide the canonical login path: either preserve business/group membership as required and make invitation provisioning create all rows atomically, or intentionally support branch-only identities through a reviewed login contract. Do not mix both models.
4. Define the full permission catalogue and role defaults. Do not treat `role=admin` or `role=manager` as a hidden bypass unless the server explicitly defines it.
5. Add a versioned permission document and a compatibility function that fails closed. Keep old flat permissions until a staged conversion is validated; never infer new sensitive grants from old generic `create` or `edit` flags.
6. Update the assignment writer and UI to validate only known module/action keys and display the saved server-returned document.
7. Move every sensitive operation to server-side RLS or narrowly scoped transactional RPCs. The React menu can mirror permissions for usability but cannot be the authority.
8. Add direct API tests for owner, business admin, branch admin, manager, staff with each grant, staff without a grant, inactive assignment, unrelated business and unassigned user.
9. Test invitation pending/accepted/revoked states and idempotent retry before enabling the invitation UI.
10. Deploy to staging, verify existing owner access, and obtain approval before production migration or staff account conversion.

## Read-only diagnostic added

`supabase/diagnostics/inspect_staff_permission_data.sql` reports aggregate role counts, legacy/module permission shape counts, malformed flat permission values, invalid branch assignments and whether active assigned users have the membership rows expected by current login. It does not output user identifiers or alter data.

## Explicitly not done

- No live Supabase SQL was run.
- No permission rows were migrated or rewritten.
- No staff invitation was sent.
- No local PIN accounts were deleted.
- No login resolver, Edge Function, RLS policy or production RPC was changed.
