# Module permission contract

Status: application-side catalogue and test contract only. This document does not change deployed Supabase authorization.

## Versioning

The target permission document is a JSON object with:

- `schema_version: 1`
- `modules`: a map of module names to action-name boolean maps.

Example:

```json
{
  "schema_version": 1,
  "modules": {
    "sales": {
      "view": true,
      "create": true,
      "collect_payment": false,
      "discount": false,
      "create_return": false,
      "confirm_refund_payout": false,
      "create_exchange": false
    }
  }
}
```

The current `src/permissionUtils.js` catalogue currently accepts the module map directly (without this envelope) for its pure helper functions. The database rollout must choose one persisted shape and update all readers/writers together. Do not silently mix the two formats.

## Catalogue

The current code catalogue is authoritative for the application helper and its tests:

| Module | Actions |
| --- | --- |
| dashboard | view |
| sales | view, create, collect_payment, discount, create_return, confirm_refund_payout, create_exchange |
| inventory | view, create, edit, delete, adjust_stock |
| purchases | view, create, record_supplier_payment |
| customers | view, view_financials, edit, issue_store_credit, redeem_store_credit |
| suppliers | view, create, edit, record_supplier_payment |
| expenses | view, create, edit, delete |
| cash_register | view, request_cash_in, request_cash_out, approve, reject |
| invoices | view, share |
| vouchers | view, create, edit, delete, redeem |
| stock_transfers | view, create, approve |
| reports | view, export |
| branches | view, create, edit |
| staff | view, invite, edit_permissions, deactivate |
| settings | view, edit |
| backup | export, restore |

Any new action must be added to this catalogue and to its UI, server policy/RPC checks, audit event mapping, and tests in the same reviewed change.

## Current role templates

`createRolePermissionDefaults("staff")` and `createRolePermissionDefaults("manager")` return editable starting templates. They are not applied to users automatically.

- Staff template grants basic dashboard, sales view/create, inventory view, customer view and invoice view.
- Manager template grants routine operational permissions including collection, discounts, returns, stock adjustment and cash requests.
- Neither template grants cash approval, refund payout confirmation, staff permission editing, backup restore, or branch administration.
- Unknown roles and `admin` intentionally receive an empty document. Business-owner/admin bypass must be a separate server-side rule, not an implied client template.

An administrator must review and save every grant explicitly. Template generation must never overwrite an existing assignment without a confirmation and a server-side audit event.

## Fail-closed rules

1. Only a known module and known action can be granted.
2. Only literal JSON boolean `true` grants access. Missing, null, string, numeric and malformed values deny.
3. Unknown keys are ignored and never interpreted as wildcard grants.
4. Legacy flat `view/create/edit/delete` values are not promoted to module grants.
5. Inactive branch membership denies all branch operations.
6. The authenticated actor and business/branch scope come from the verified server session, never client-supplied IDs alone.
7. Every sensitive mutation is checked inside the database/RPC transaction, not just in React.
8. UI visibility is a usability mirror only; direct REST/RPC calls must be denied without the corresponding grant.
9. Permission changes and membership activation/deactivation require an audit event with actor, target, branch, before/after values and timestamp.
10. A permission change must not let an administrator grant powers they themselves are not authorized to delegate, unless a separately approved owner rule permits it.

## Legacy migration strategy

Do not convert legacy flat permissions by mapping `create=true` to every module's create action or `edit=true` to every edit action. That would broaden access.

Recommended safe conversion:

- Preserve a read-only copy of existing permission JSON for rollback/audit.
- Create a versioned target document with all actions false.
- Apply a reviewed role template only after an administrator confirms each user's actual job responsibilities.
- Save the document through one server-side RPC that validates the actor's authority and writes the audit event atomically.
- Keep legacy columns/readers until all application versions and server policies have moved to the new contract.
- Test old sessions, newly invited users, inactive users, branch changes, and direct API access before retiring legacy support.

## Required database-side checks

The production implementation must enforce the same catalogue using trusted SQL functions or narrowly scoped RPCs. At minimum test:

- Staff with `sales.create` cannot collect payments without `sales.collect_payment`.
- Staff with `cash_register.request_cash_out` cannot approve the request without `cash_register.approve`.
- Staff with `sales.create_return` cannot confirm a refund payout without `sales.confirm_refund_payout`.
- Staff with `customers.view` cannot read restricted financial fields without `customers.view_financials`.
- Branch A grants never authorize Branch B.
- Deactivation blocks existing access on the next database request.
- A client cannot self-assign `admin`, change business IDs, or forge another actor.
- Concurrent permission edits preserve a consistent audit trail.
- Existing business owner access remains functional after rollout.

## Current implementation boundary — 2026-12-28

The module/action format is partially implemented, not merely a future helper:

- normalizeBranchPermissions preserves legacy flat booleans and the known nested module/action document.
- Staff invitation and assignment writers carry the nested document; the consolidated SQL provisioning RPC validates the supported allow-list and literal booleans.
- has_branch_module_access and transactional/RLS changes enforce the operational modules listed in the staff authorization rollout gap review: inventory, selected sales lifecycle actions, purchases, expenses, supplier/customer payments, Cash Register and Reports.
- App.jsx and selected feature screens mirror grants for usability. UI gating is never the security boundary.

The catalogue intentionally includes more modules than the database currently enforces. Do not advertise all catalogue entries as secure grants until their server policies/RPCs and direct API negative tests are implemented. Store-credit issue/redeem is separately tracked in Draft PR #236. Customer financial read visibility is implemented in dependent Draft PR #241 with PostgreSQL default-deny tests, but is not merged or production-deployed. Voucher action enforcement is implemented in Draft PR #240 with PostgreSQL integration tests but is not merged or production-deployed. The current main invitation Edge Function also still needs its assignment-failure Auth cleanup hardening; that fix is in Draft PR #237 and is not deployed.

Before production rollout, verify deployed migrations and Edge Function version, branch/child-table isolation, audit records, direct API denials, Auth email delivery and owner approval.
