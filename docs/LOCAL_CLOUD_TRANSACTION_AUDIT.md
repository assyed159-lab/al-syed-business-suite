# Local storage and cloud transaction boundary audit

## Verified current behavior

The current POS and purchase screens are browser-local workflows:

- `src/Sales.jsx` reads and writes products, customers, vouchers, and sales through `getBranchData` and `saveBranchData`.
- Sale completion saves voucher usage, stock changes, and the sale as separate browser `localStorage` writes. It attempts compensating rollback if a later write fails, but this is not an atomic database transaction and does not coordinate multiple devices.
- `src/Purchases.jsx` reads and writes products, purchases, supplier payments, and suppliers through the same branch-local storage helpers.
- `src/storage.js` stores branch records under keys shaped like `alsyed_suite_branch_<branchId>_<recordKey>`. This provides browser-local branch separation only.
- The existing Supabase helpers in `src/supabase.js` cover authentication, business/branch membership, branch records, and cash-register request operations. The POS and purchase screens inspected here do not call Supabase for checkout or purchase persistence.

## What this means

1. A sale saved in one browser is not automatically available to another device through the database.
2. Two devices can edit the same local stock independently; there is no cross-device stock lock or atomic decrement.
3. A sale's voucher, stock, and sale records can be left inconsistent if a browser closes or storage fails between separate writes.
4. A purchase's stock, purchase history, and supplier balance updates are also separate local writes with compensating rollback, not one atomic transaction.
5. A successful local save must not be described as a cloud-synced or centrally backed-up transaction.

## Safe cloud migration design (not implemented)

Before switching POS or Purchases to cloud persistence:

- Inspect the actual live schema and exact columns/constraints for `sales`, `sale_items`, `purchases`, `purchase_items`, `supplier_payments`, products, vouchers, and customer records. Do not infer line-item schemas from table names.
- Design one database RPC/transaction per checkout and purchase. The transaction should validate business and branch scope, lock affected stock rows, validate stock and voucher limits, write the parent and all child rows, adjust inventory, and record payments together.
- Use idempotency keys so a retry after a network timeout cannot create a duplicate sale or purchase.
- Enforce module/action authorization in the database for each operation. The browser must not be trusted to supply its own user identity, branch authorization, price overrides, or approval status.
- Add branch-aware RLS to child tables using verified parent relationships. A parent-table RLS policy does not automatically protect separately queried child tables.
- Preserve offline local records until a reviewed import/sync process reconciles them. Do not overwrite or silently discard browser data during cloud cutover.
- Add migration/backfill reports and conflict handling before enabling multi-device writes.

## Deployment and activation restrictions

- SQL files committed to GitHub are not automatically applied to Supabase.
- Do not apply new RLS migrations until the live schema, current policies, constraints, backups, and rollback plan are reviewed.
- Do not enable cloud checkout, cloud purchase, or multi-device stock claims until the transaction RPCs and direct API authorization tests pass.
- This audit is repository documentation only; it does not change application behavior or live database state.
