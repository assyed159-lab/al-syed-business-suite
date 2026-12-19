# Staff permissions: verified application route mapping

This mapping was prepared from the current `src/App.jsx`, `src/UserManagement.jsx`, `src/supabase.js`, and branch-staff migration. It records the actual UI surface before any permission implementation is changed.

## Current route names and current gate

| Current page label | Component | Current UI gate |
| --- | --- | --- |
| Dashboard | inline dashboard | All signed-in sessions |
| Sales & POS | `Sales` | All signed-in sessions |
| Inventory | `Inventory` | All signed-in sessions |
| Expenses | `Expenses` | All signed-in sessions |
| Purchases | `Purchases` | All signed-in sessions |
| Invoices | `Invoices` | All signed-in sessions |
| Customers | `Customers` | All signed-in sessions |
| Vouchers & Coupons | `Vouchers` | Admin only |
| Suppliers | `Suppliers` | All signed-in sessions |
| Cash Register | `CashRegister` | All signed-in sessions |
| Accounts | `Accounts` | Admin only |
| Reports | `Reports` | Admin only |
| Backup & Restore | `Backup` | Admin only |
| User Management | `UserManagement` | Admin only |
| Settings | `SettingsPage` | Admin only |
| Branch Management | `BranchManagement` | Verify exact menu placement before enforcement |
| Stock Transfers | `StockTransfers` | Verify exact menu placement before enforcement |

The app currently decides between a fixed `staffPages` allowlist and the full admin menu using `user.role === "admin"`. This is a presentation/navigation gate, not module-level authorization. The page-selection guard repeats the same fixed allowlist. Quick Actions on Dashboard also call the page selector directly.

## Verified current cloud permission storage

- `branch_memberships.permissions` is JSONB.
- `has_branch_access(business_id, branch_id, permission)` checks a single top-level JSON key using `permissions ->> permission`.
- `src/supabase.js::saveBranchMembership` currently normalizes only four top-level keys: `view`, `create`, `edit`, and `delete`.
- `src/UserManagement.jsx` currently exposes those generic four checkboxes.
- Existing operational RLS policies must be inspected table by table; storing a permission key does not enforce it unless the relevant RLS policy or trusted server operation checks it.
- Existing browser PIN users are localStorage records, not authenticated Supabase identities.

## Proposed stable grant key convention

Use one flat JSON key per module/action, matching the current helper's single-key interface:

- `dashboard.view`
- `sales.view`, `sales.create`, `sales.edit`, `sales.refund`, `sales.cancel`, `sales.discount`
- `inventory.view`, `inventory.create`, `inventory.edit`, `inventory.delete`, `inventory.adjust_stock`
- `purchases.view`, `purchases.create`, `purchases.edit`, `purchases.delete`
- `customers.view`, `customers.create`, `customers.edit`, `customers.delete`, `customers.view_financials`
- `suppliers.view`, `suppliers.create`, `suppliers.edit`, `suppliers.delete`, `suppliers.record_payment`
- `expenses.view`, `expenses.create`, `expenses.edit`, `expenses.delete`
- `cash_register.view`, `cash_register.request_cash_in`, `cash_register.request_cash_out`, `cash_register.approve`, `cash_register.reject`
- `invoices.view`, `invoices.create`, `invoices.share`
- `reports.view`, `reports.export`
- `vouchers.view`, `vouchers.create`, `vouchers.edit`, `vouchers.deactivate`, `vouchers.redeem`
- `stock_transfers.view`, `stock_transfers.request`, `stock_transfers.approve`, `stock_transfers.dispatch`, `stock_transfers.receive`
- `staff.view`, `staff.invite`, `staff.edit_permissions`, `staff.deactivate`
- `branches.view`, `branches.create`, `branches.edit`
- `settings.view`, `settings.edit`

Missing keys must deny. Never infer permissions from role labels alone except for the explicit business-owner/admin policy implemented and verified in trusted database logic.

## Implementation order

1. Resolve the login identity contract before staff invitations: current login requires exactly one `business_members` and one `business_group_members` row, while the invitation function currently creates only Auth identity plus `branch_memberships`.
2. Replace browser PIN login/management with Supabase Auth staff identities; preserve the warning until replacement is deployed and tested.
3. Extend the assignment editor to the flat module/action grant keys above; reject unknown keys server-side.
4. Apply branch-aware RLS to every protected parent and child table and use exact grant keys in the policies/RPCs.
5. Gate the UI routes and actions from the same permission vocabulary for usability, while keeping database enforcement authoritative.
6. Verify API denials for every sensitive operation using separate owner, branch admin, manager, staff, and unassigned test accounts.

## Safety boundary

No production staff invitations, no claims of secure staff PINs, and no live RLS changes are authorized by this document. The UI editor alone must never be described as secure authorization.
