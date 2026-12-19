# Branch authorization coverage audit

Reviewed against the committed migrations 002–007 and current application permission editor.

## Current database-enforced parent-table coverage

Migration 004 adds restrictive branch checks to these parent tables:

| Table | SELECT | INSERT | UPDATE | DELETE | Permission vocabulary |
| --- | --- | --- | --- | --- | --- |
| products | yes | yes | yes | yes | view/create/edit/delete |
| sales | yes | yes | yes | yes | view/create/edit/delete |
| purchases | yes | yes | yes | yes | view/create/edit/delete |
| customers | yes | yes | yes | yes | view/create/edit/delete |
| expenses | yes | yes | yes | yes | view/create/edit/delete |
| suppliers | yes | yes | yes | yes | view/create/edit/delete |
| cash_register_transactions | yes | yes | yes | yes | view/create/edit/delete |

Migration 005 makes malformed or missing JSON values deny access. Migration 006 restricts helper execution to authenticated users. Migration 007 pins the SECURITY DEFINER helper to an empty search path.

## Important limits

1. The current permission editor writes only four generic flags: `view`, `create`, `edit`, `delete`. It does not yet save the module/action grants proposed in `STAFF_PERMISSION_ROUTE_MAPPING.md`.
2. Migration 004 applies the same generic grant names to every parent table. For example, a single `edit` grant is not independently scoped to sales, inventory, purchases, or expenses.
3. The child tables `sale_items`, `purchase_items`, and `supplier_payments` are not included in migration 004. Their existing business-level policies therefore need a separately verified branch-aware design.
4. The cash request review trigger requires a business admin. Branch manager approval is not currently supported by that trigger, even if the UI were to expose an approval button.
5. UI navigation filtering is not server authorization. Route-level and action-level checks still need to be added after the trusted permission vocabulary is enforced in database policies/RPCs.
6. The current invitation flow remains blocked by the mismatch between login's business membership requirements and the assignment rows created by the invite function.

## Safe implementation sequence

- First inspect the live Supabase schema and policy definitions using `supabase/diagnostics/inspect_staff_membership_contract.sql` and a separate child-table inspection.
- Design and test child-table authorization using the parent record's business and branch ownership; do not invent a `branch_id` column on child tables.
- Introduce module/action grant keys with a migration that explicitly handles legacy generic grants. Decide whether to preserve legacy grants as a temporary migration bridge or revoke them; do not silently broaden access.
- Update the assignment editor and server-side input validation to use the same allowlisted permission keys.
- Update every protected RLS policy and privileged RPC to use the exact module/action key.
- Add branch-scoped cash review rules and enforce separation of requester and approver where required.
- Add route/action UI gating only after database enforcement exists.
- Verify with separate authenticated test identities and direct API requests.

## Deployment status

This is a source-code migration audit only. It does not establish that migrations 002–007 are applied to the production Supabase project. It does not certify production branch isolation or staff security.
