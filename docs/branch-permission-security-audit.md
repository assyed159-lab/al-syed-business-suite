# Branch Permission Security Audit

**Date:** 2026-12-21  
**Branch:** `integration/subscription-licensing-review`  
**Scope:** Read-only review of frontend navigation, permission catalogue, staff invitation/assignment validation, cloud transaction RPCs and production function definitions. No production writes were performed.

## Frontend route enforcement

- `src/App.jsx` loads the active branch membership permissions and normalizes them through `src/permissionUtils.js`.
- Staff navigation is filtered by the required module/action grant. Pages that combine protected data require all declared additional read grants.
- Owner/admin-only pages are separately blocked for staff, even if a stale or unexpected permission key is present.
- Stock Transfers is intentionally business-admin-only: it is in the admin-only page set, its data is protected by business-admin RLS, and its transaction RPC checks `is_business_admin(p_business_id)`. There is no staff-grantable stock-transfer permission in the canonical catalogue. This is consistent across UI and database.

## Cash register action boundaries

- Branch staff can submit cash-in/cash-out requests only when the matching `cash_register.request_cash_in` or `cash_register.request_cash_out` permission is granted.
- Approval/rejection is business-admin-only; an approved request creates the cash-ledger movement in the same server-side transaction.
- Opening balances and daily close are business-admin-only in the UI and enforced again by their SECURITY DEFINER RPCs.
- The staff permission migration rewrites generic branch permission checks to exact module/action checks, including transaction-type-specific cash request permissions. Its tests assert both cash request actions, opening-balance and close-day actions, and reject leftover generic branch permissions.
- The production project currently still has the pre-integration function definitions because PR #13 migrations have not been applied. The new permission enforcement described above is therefore verified against the integration migration and disposable PostgreSQL tests, not claimed as live production behavior.

## Permission catalogue consistency

- The same module/action catalogue is validated across frontend `PERMISSION_CATALOG`, staff invitation Edge Function and both SQL assignment RPC validators.
- Unknown modules/actions and non-boolean grants are rejected.
- Missing permissions default to denied; generic legacy grants are not promoted into sensitive actions.

## Verification and disposition

- Reviewed `src/App.jsx`, `src/permissionUtils.js`, `src/UserManagement.jsx`, `src/StockTransfers.jsx`, `src/CashRegister.jsx`, `src/supabase.js`, the staff permission and stock-transfer migrations, and their PostgreSQL regression tests.
- All eight CI workflows for application commit `4ad95f8dc2e859e631b6e1e8ed2310b02e37cb48` passed, including the staff permission PostgreSQL assertions, stock transfer PostgreSQL integration, POS/purchase transaction checks and application build/tests.
- No permission policy, function, grant, row, migration history or production setting was changed during this audit.
- No new security defect requiring a code change was identified in the reviewed route/RPC boundaries. Continue review of remaining modules and end-to-end authorization paths.
