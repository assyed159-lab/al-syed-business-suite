# Local storage and cloud transaction boundary audit

Review date: 2026-12-22  
Scope: active application source on `main`, cloud transaction helpers, and the remaining legacy-data boundary.

## Current active workflow findings

The active authenticated online workflows now use Supabase-backed reads and trusted transaction RPCs for the core operational modules:

- **POS sales:** `src/Sales.jsx` loads cloud products, customers, and vouchers and submits checkout through `commitPosSale`. The UI disables checkout unless cloud data is ready; its status explicitly identifies cloud stock, checkout, voucher, and invoice sync.
- **Purchases:** `src/Purchases.jsx` submits purchase creation through `commitPurchase` and supplier payments through the cloud payment workflow. Local purchase/payment saving is disabled when cloud access is unavailable.
- **Expenses:** `src/Expenses.jsx` submits expenses through `commitExpense`; local-only expense saving is disabled.
- **Customers:** `src/Customers.jsx` loads branch-scoped customer profiles, invoices, and store credits from Supabase. Customer profile changes and invoice payments use transaction RPC helpers; store-credit issue/redemption also use cloud transaction helpers.
- **Suppliers:** `src/Suppliers.jsx` loads cloud suppliers, purchases, and supplier payment events. Supplier profile changes, deletion, and payment collection use cloud-backed helpers.
- **Sales lifecycle:** the application has cloud-backed invoice, payment, return, and exchange workflows. Dashboard and reporting modules consume cloud records for the selected branch.
- **Inventory and cash:** product/category/stock movement operations, stock transfers, cash-register approvals, cash ledger, and daily closing have dedicated cloud operations and database migrations.

These are source-level implementation findings. They do not replace end-to-end acceptance tests with real shop accounts, branches, staff roles, and payment methods.

## Remaining local/cloud boundary

Cloud-backed active workflows do **not** mean all historical browser data has been migrated.

- Existing records stored in browser localStorage may remain on the original device and are not automatically imported into Supabase.
- Local browser backup and Supabase cloud export are separate archives. Cloud export is not a one-click restore.
- Some presentation preferences and legacy caches may remain device-local by design.
- Offline access is a limited cached workspace; it is not multi-device synchronization and must not be used to claim that offline transactions have been committed to the cloud.
- Historical records without detailed payment, cash-ledger, or stock-movement evidence remain unreconciled. Do not fabricate ledger or stock events to make old totals appear complete.

## Safety requirements for any future migration

Before importing legacy browser records:

1. Create and retain a browser backup and a cloud export.
2. Inventory local records by business, branch, and record type without modifying them.
3. Produce a dry-run report with row counts, duplicate matches, invalid references, and conflicts.
4. Resolve customer/product/supplier identity mapping and branch assignment explicitly.
5. Import through reviewed server-side transactional operations; do not bypass RLS or write directly to protected financial tables.
6. Make retries idempotent and preserve original local records until post-import reconciliation is approved.
7. Reconcile sales, payments, supplier balances, expenses, stock, returns, exchanges, and cash-ledger evidence before declaring cutover complete.

## Verification and deployment boundary

- The application source and current migrations are version-controlled in GitHub.
- GitHub Pages deployment does not apply SQL migrations to Supabase.
- A successful frontend build does not prove live RLS policies, RPC behavior, or historical data reconciliation.
- Do not apply unreviewed migrations or modify live business data during a documentation or source audit.
- Do not enable subscription/payment activation until the platform-admin identity and payment-verification controls are formally approved.

## Historical note

The earlier 2026-12-18 review described POS and purchase operations as browser-local. That finding was accurate for the source inspected at that time but has been superseded by the cloud transaction implementation now present in the active source. The legacy-data migration gap remains open.
