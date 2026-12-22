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


## Frontend mutation-handler defense in depth (2026-12-21)

The component-level permission audit found that several controls were hidden/disabled correctly, but a few handlers did not independently re-check their action grants before attempting a cloud mutation. The handlers now enforce the same grants at invocation time:

- Inventory product create/edit/archive and stock adjustment handlers check their exact `inventory.*` actions; category create/rename/delete handlers check business-admin status.
- Customer profile create/edit, payment collection, store-credit issue and redemption handlers check their exact `customers.*` grants.
- Supplier create/edit/delete and payment handlers check their exact `suppliers.*` grants.
- Cash register cash-in/cash-out submission checks the selected request-specific grant; request review, opening balance and daily close handlers re-check business-admin status.
- POS voucher redemption re-checks `vouchers.redeem`.

Added `tests/frontendPermissionGuards.test.js` to protect these handler-level guards from regression. Database RPC/RLS authorization remains the final security boundary; these frontend checks provide defense in depth and prevent avoidable unauthorized RPC attempts.

Files changed:
- `src/Inventory.jsx`
- `src/Customers.jsx`
- `src/Suppliers.jsx`
- `src/CashRegister.jsx`
- `src/Sales.jsx`
- `tests/frontendPermissionGuards.test.js`

Commits:
- `b14fafb0eeb5bec75078c2ddf1e3426fab110d2a`
- `849e3b9b4c898d6bcefef91031db5a42ad9e097f`
- `6938dfd2cadc2a9fad2f4e98504888d3d402ac2c`
- `52cfdbb1661e57ddb76ea9f2b6159e862b4311a1`
- `c1b6699ef5ee9df1b32cdc17e7e7045b6a827d4e`
- `c1118d19cc11e57adc7db7aaee9d49f7435dcaf6`
- `23b4b70df8da36f77654f1ed1d5caeda2e0f4f2a`
- `cedcfa2ddb472690f9eaa2dd75e5b6815b7abd15`

All 8 GitHub Actions workflows for final application commit `cedcfa2ddb472690f9eaa2dd75e5b6815b7abd15` completed successfully, including the full Node test suite, Vite production build, PostgreSQL transaction integration, migration syntax, stock transfer, cloud backup, subscription and RLS checks. No production changes were made.


## Direct REST mutation boundary follow-up (2026-12-21)

Read-only review covered the direct REST mutations in active `src/supabase.js` and their corresponding production RLS policies / integration-branch permission migration:

- Branch create/update/deactivate: production policies require `is_business_admin(business_id)`; active Branch Management is an admin-only surface. Staff branch access is read-only and branch-scoped.
- Product category create/rename/delete: production RLS policies require business admin; active Inventory UI and mutation handlers are admin-only for category changes.
- Voucher create/update/delete: production currently allows business-admin ALL and branch-member SELECT. The draft staff-permission migration adds separate action-scoped staff insert/update/delete policies (`vouchers.create/edit/delete`) while preserving the admin policy.
- Supplier create/update/delete: production policies currently use generic `has_branch_access(...,'create/edit/delete')`; the draft migration rewrites these to `suppliers.create/edit/delete`. Active UI handlers also check the matching permission before calling the REST mutation.
- Core POS, purchase, inventory stock, customer, cash, return/exchange and supplier-payment financial writes remain on the protected transaction RPC paths.

A response-verification defect was found in direct deletes: `deleteCloudSupplier` and `deleteCloudInventoryCategory` previously used `Prefer: return=minimal` and returned success even if RLS/filtering deleted zero rows. Updated both to request `return=representation` and require exactly one deleted row before confirming success. Added mocked authenticated-request regression tests for supplier deletion success and no-row/RLS denial.
- Implementation commit: `ae0c12216956140e95ea956eadd3c8371214a1cd`.
- Supplier deletion test commit: `39a0021c9a12196e88870e6bb94418fe94a89521`.
- Full CI for the latest test commit is queued/in progress; do not treat this fix as verified until the Build and all required workflows complete.
- Production policies were inspected read-only. No production grants, policies, rows, settings or migrations changed. The draft permission migration is not applied to production.


A related branch-management confirmation gap was also closed:
- `createBusinessBranch` previously returned `null` when the REST insert response contained no row, while the UI handler displayed success without checking the returned value.
- It now requires exactly one returned branch row and throws a clear error if the RLS-filtered insert returns no representation.
- Mocked authenticated REST tests cover both a successful branch creation and a zero-row/RLS denial response.
- Implementation commit: `5aa88b19826892c1a94a52360d3404f5aa0ea709`; test commit: `750e7e340c9e9268f2e827d91ad1096e77845264`.
- CI for the latest test commit is pending.


## Returns/exchanges PostgreSQL authorization verification (2026-12-21)

The disposable PostgreSQL returns/exchanges suite now applies the real store-credit, sales-return, sales-exchange, exchange-hardening and refund-replay migrations. It verifies:
- Inactive branches cannot create returns.
- A branch ID belonging to a different business is rejected for both returns and exchanges, even with a deliberately mismatched permission fixture row.
- Missing action-level create permission blocks both RPCs.
- Denied operations leave no transaction request or operational records.
- Return/exchange transaction integrity, refund ledger replay, customer-credit creation and insufficient-stock rollback are also exercised.

The full suite passed in the `sales-returns-exchanges-postgres` job of GitHub Actions run `50850804676` for test commit `b8bc06e1ddd62685bd8a16ba884ebf8793e85ee9`. All eight required PR workflows for that commit completed successfully. These are disposable fixture results, not production migration results; production remains unchanged.


## Customer store-credit retry audit (2026-12-21)

A further idempotency review found two retry edge cases in the store-credit RPCs:
- When the optional issue reference was blank, the first request generated a random reference but the replay compared that stored value with NULL. A successful first issue followed by a lost response could not be acknowledged on retry.
- Redemption replay validated credit, invoice, customer, branch, type and amount, but did not compare the original note. Reusing the key with a changed note could be acknowledged as the same request.

Added migration `20261221120000_harden_store_credit_idempotency_replay.sql`:
- Derives the optional reference deterministically from the idempotency UUID before replay comparison and stores that exact value.
- Adds note equality to redemption replay validation while retaining the existing branch check.
- Preserves the current authenticated-only RPC grants and does not enable direct table writes.

Extended the disposable PostgreSQL suite to cover optional-reference issue retry, changed-payload rejection, credit redemption balance/invoice updates, replay, changed-note rejection, over-redemption and no cash-ledger side effects. The migration is applied in the test workflow after the existing `202612210030_store_credit_retry_integrity_guards.sql`.

Implementation/migration commit: `ba0297700bda7acda3f99a63772a6f8f500feaca`. CI is pending for this commit; do not call this verified until all required workflows pass. No production migration or data change was made.


Store-credit retry migration and expanded PostgreSQL verification update:
- Corrected the migration's inner dollar-quote terminator after the first disposable run identified the SQL parse error.
- Re-ran the complete CI matrix for migration commit `4d0f527fdff6e5de7738c77b9ce9dd35a99b8f23`: all eight required PR workflows completed successfully.
- The POS/Purchase workflow's `sales-returns-exchanges-postgres` job applied the complete migration chain in version order, including `202612210030_store_credit_retry_integrity_guards.sql` and `20261221120000_harden_store_credit_idempotency_replay.sql`, and the expanded integration SQL passed.
- Verified deterministic optional-reference issue replay, changed issue payload rejection, credit redemption with atomic invoice update, exact note replay guard, over-redemption rejection, no duplicate transactions and no cash-ledger entries from store-credit operations.
- The earlier failed run was isolated to the disposable test database and did not affect production.
