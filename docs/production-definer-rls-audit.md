# Production PostgreSQL RLS and SECURITY DEFINER Audit

**Audit type:** Read-only production catalog inspection  
**Date:** 2026-12-21  
**Project:** Al Syed Business Suite Supabase production project  
**No changes made:** No SQL writes, DDL, grants, policies, functions, settings, or business records were modified.

## Results

### Row-level security
- All 33 inspected public base tables have RLS enabled.
- RLS is not forced on these tables. This is recorded as a configuration fact, not automatically a defect: table owners and privileged server roles may bypass RLS, so client grants and RPC boundaries remain important.
- Two tables had no policies in the inspected catalog: `business_transaction_requests` and `supplier_payments`. Direct table privileges were also absent for anon and authenticated on both, so the absence of policies does not create a direct Data API access path for those roles.
- Selected financial/audit tables (`cash_ledger_entries`, `sales_returns`, `sales_exchanges`, `stock_movements`, `voucher_redemptions`) grant authenticated SELECT but not direct INSERT/UPDATE/DELETE. This is consistent with protected write RPCs.

### SECURITY DEFINER functions
- All inspected public SECURITY DEFINER functions set an empty search_path (`search_path = ""`).
- None of the inspected functions is executable by anon.
- Authenticated execution is limited to the intended API/helper functions; the branch staff assignment function is service_role-only, and the stock-movement capture function is trigger-only (no anon/authenticated/service_role EXECUTE grant was reported).
- All user-facing SECURITY DEFINER functions inspected reference `auth.uid()` directly or call authorization helpers that bind access to the current authenticated user. The service-role-only assignment function is the deliberate exception and is not callable by authenticated clients.
- Reviewed the group-manager add/remove, business/group creation and linking, cash request review, branch access helpers, and stock-movement trigger definitions. Owner/admin checks and current-user checks were present where expected.
- No public views or materialized views were found in the public schema, so no view-based RLS bypass was identified in this pass.

### Production vs integration branch distinction
- Production's current branch policies still contain the older generic permission labels (for example `view`, `create`, `edit`, `delete`) where applicable.
- PR #13's draft migration `20261221080000_staff_module_permissions.sql` changes the policies and transaction RPC checks to action-specific permissions. This migration is not applied to production. Do not treat the branch's finer-grained permission catalogue as live until the owner approves the deployment plan and migration is applied.
- This audit does not certify all production policies as least-privilege; it records RLS enablement, grants and definer-function properties. The next review should compare every table's complete policy set against its intended module permissions and exercise negative cross-business/cross-branch cases in disposable PostgreSQL fixtures.

## Follow-up
1. Keep PR #13 draft and migrations unapplied until explicit owner approval.
2. Extend negative authorization tests for cross-business, inactive branch, disabled membership, and staff actions lacking individual grants.
3. Revisit RLS FORCE and table-owner/bypassrls considerations only as part of a reviewed deployment plan; do not blanket-force RLS or revoke grants.
