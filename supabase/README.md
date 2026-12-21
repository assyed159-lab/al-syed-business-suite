# Supabase database setup — Al Syed Business Suite

This folder contains database migrations for the existing Al Syed Business Suite Supabase project. **GitHub Pages deployment does not run these SQL files.** They must be applied to the intended Supabase project separately.

## Current branch migration order

Apply the branch migrations in this exact order, once, after taking a database backup and verifying the preflight checks:

1. `202612180001_cash_register_requests.sql` — creates the cash-in/cash-out request ledger and admin review guard.
2. `202612180002_branch_foundation.sql` — creates the branch foundation, default-branch backfill, branch references and indexes.
3. `202612180003_branch_staff_access.sql` — creates branch memberships and the branch permission-check function.
4. `202612180004_branch_operational_rls.sql` — adds restrictive branch-level policies to the operational tables named in the migration.
5. `202612180005_harden_branch_permission_check.sql` — makes permission checks fail closed for malformed permission values.
6. `202612180006_restrict_branch_helper_execute.sql` — limits direct execution of the helper function to authenticated users.
7. `202612180007_pin_branch_helper_search_path.sql` — pins the helper function search path.
8. `202612190001_branch_child_table_rls.sql` — adds reviewed restrictive policies for transaction child tables.

## Transaction ledger migrations

The following files are present in GitHub but are not proof that their tables exist in the live Supabase project:

- `202612190002_sale_payment_ledger.sql` — append-only customer receipt/refund events.
- `202612190003_supplier_payment_events.sql` — append-only supplier payment events.
- `202612190004_supplier_payment_allocations.sql` — allocations of supplier payment events to purchase invoices.
- `202612190005_unified_cash_ledger.sql` — authoritative cash/account ledger; depends on the branch foundation.
- `202612190006_business_transaction_idempotency.sql` — private request registry for idempotent POS and purchase RPCs. It does not create either RPC and does not alter operational records.

**Do not apply these migrations to production yet.** First verify the complete dependency order in a disposable staging project, take a restorable backup, and confirm the live schema. In particular, the unified cash ledger depends on `public.branches`.

## Important prerequisites and limitations

- These are incremental migrations, not a complete database bootstrap. The existing project must already contain the tables and helper functions referenced by the SQL, including `businesses`, `business_members`, `business_group_members`, branch dependencies, `is_business_member(uuid)`, and `is_business_admin(uuid)` as applicable.
- The branch foundation migration relies on the existing operational table definitions. Review the target database schema and take a restorable backup before applying.
- Do not skip or reorder migrations 002–008. Migration 004 depends on the branch assignment function from migration 003.
- The restrictive policies cover the exact tables listed in each migration. Child/ledger tables require their own reviewed policies before claiming complete branch isolation.
- Applying these SQL files does not migrate browser-local POS records to the cloud. Cloud checkout/purchase transactions and their item rows need separate atomic database RPCs.
- Branch assignment API helpers in `src/supabase.js` require the branch foundation and staff-access migrations to exist. They accept an existing Supabase Auth user ID; they do not invite or create staff Auth users.
- The current browser-local staff PIN screen is not a secure authentication or authorization mechanism. Do not use it as production access control.
- The cash register UI requires migration 001, and branch filtering/policies require the later branch migrations.

## Safe activation checklist

Before applying these migrations to production:

- Confirm the Supabase project is the intended project.
- Export a database backup and confirm that it can be restored.
- Compare the live table/constraint/function definitions with the SQL assumptions.
- Verify branch backfill and child-table preflight checks in staging.
- Apply the migrations in a controlled maintenance window.
- Test owner/admin access and staff access with separate test accounts.
- Verify that a staff account without an explicit branch assignment cannot read or change that branch's records.
- Verify each permission independently: view, create, edit, and delete.
- Test cash requests as staff and approve/reject as admin.
- Test payment allocations, idempotency retries, and ledger reconciliation before enabling cloud transaction writes.

**Status note:** Committing SQL to GitHub does not mean it has been applied to Supabase. Until the live database migrations and authorization tests are confirmed, branch-level database isolation and cloud POS/purchase writes must be treated as pending.


## Legacy supplier payment export access

The legacy `public.supplier_payments` table has no branch column and is not the current supplier-payment ledger. Its historical rows must still be preserved in cloud exports. Migration `202612210050_supplier_payments_admin_backup_rpc.sql` exposes a paginated, business-scoped SECURITY DEFINER RPC that verifies the authenticated caller is a business administrator. Direct table SELECT remains revoked; the RPC grants no anonymous access and no client write privileges. Version `050` is intentionally unique and does not depend on the subscription migrations `045`–`049`; this avoids the duplicate `045` version previously shared by the two feature branches. Apply this migration only after reviewing the production migration plan; do not run it automatically as part of GitHub Pages deployment.

## Supabase cloud backup export (draft)

The Backup & Restore screen now offers a separate **Supabase Cloud Export** for business admins. It reads the current business's RLS-visible records from the existing business, branch, customer, supplier, inventory, sales, purchase, payment, voucher and cash-ledger tables, using paginated reads.

- Export requires an online business-admin session; staff and offline sessions are rejected.
- Auth users/passwords/session tokens, Storage files, and the internal idempotency request registry are excluded.
- The cloud export has a distinct format and is rejected by the browser-local Restore flow.
- It is an archive/export, not a one-click database restore. Keep the file secure because it can contain customer and supplier information.
- Tables are read page by page, not under one database snapshot. Pause sales, purchases and stock changes during export for the most consistent result.
- **Dependency:** the cloud stock-transfer migration from PR #2 (`20261221100000_cloud_stock_transfers.sql`) must be applied before using this export, because `stock_transfers` is part of the export table set.
- The export is limited to 100,000 records and 50 MB. Large businesses need a proper server-side backup/restore process.

This is a draft GitHub change only. It does not create a paid Supabase feature, change the live database, or replace a proper restorable database backup.
