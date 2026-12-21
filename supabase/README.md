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


## Staff module/action permission hardening (draft rollout)

The draft branch contains:

- `20261221080000_staff_module_permissions.sql` — changes staff grants to strict nested `module.action` permissions, remaps branch-scoped RLS policies and transaction RPC checks, and removes direct authenticated writes to `branch_memberships`.
- `supabase/tests/staff_permissions_migration.test.js` — Node regression checks for permission mapping and migration safety assertions.
- `supabase/tests/staff_permissions_postgres_fixture.sql` and `staff_permissions_postgres.test.sql` — a disposable PostgreSQL 16 schema fixture and integration checks.

**Validation completed in free GitHub Actions:** PostgreSQL executed the migration against the disposable fixture. Integration checks exercised nested permission allow/deny, legacy flat permission rejection, admin permission updates, staff deactivation, service-role-only provisioning, invalid permission matrix rejection, RLS policy rewrites, POS discount/voucher checks, cash-in/cash-out permission separation, and revocation of direct authenticated branch-membership writes. The existing app tests and Vite build also passed.

**Important limitation:** the fixture is representative, not a full dump of the live Supabase production schema. The production migration remains unapplied; the matching Edge Function is not deployed (the live function still uses the previous permission format); and no real staff Auth account has been created for end-to-end invitation/login testing. The PR remains draft and unmerged. No production database, Edge Function, staff account, or business data was changed.

Before production rollout, complete the full live-schema compatibility review, take and verify a restorable backup, and obtain explicit approval. Then apply the migration, deploy the matching `invite-branch-staff` Edge Function, and only then deploy the frontend that depends on the nested permission payload.

## Cloud stock transfers (draft rollout)

The draft \`20261221100000_cloud_stock_transfers.sql\` migration:

- Changes product code, barcode and SKU uniqueness from business-wide to branch-specific, allowing the same catalog item to have independent stock records in different branches.
- Adds a business-scoped stock transfer ledger with source/destination branch and product snapshots, quantity math checks, and a unique idempotency key.
- Adds an admin-only \`commit_stock_transfer\` RPC. It locks source and destination product rows, verifies both branches are active, moves stock atomically, writes both stock movement records, and records the transfer.
- Adds an admin-only cloud transfer history read policy. Direct authenticated table writes are revoked.
- Replaces the browser-local stock transfer screen with Supabase-backed transfer and history calls. The same request key is reused after an uncertain response to prevent duplicate stock movement.

**Status:** this is a draft GitHub change only. Free GitHub Actions has executed the migration against a disposable PostgreSQL 16 fixture and exercised destination-product creation, existing destination-product updates, stock movement history, idempotent replay, insufficient-stock rollback, same-branch uniqueness, and inactive-branch rejection. The fixture is representative, not a full dump of the production Supabase schema. Existing app tests and the Vite build also pass. Before production use, complete the full production-schema compatibility review, backup/restore plan, and explicit production approval. No production data or schema has been changed.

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

## Owner registration, trials, devices and subscription payment requests

The following newer migrations are staged in the owner-onboarding/licensing feature branch and are **not applied to production**:

1. `202612210045_owner_self_registration.sql` — provisions a new owner's group, business, memberships, Main Branch, PKR settings and a 14-day trial when an Auth signup explicitly uses the business-owner onboarding flow.
2. `202612210046_business_device_licensing.sql` — records per-business browser/PWA device activations and enforces the subscription device limit through admin-controlled activation/deactivation RPCs.
3. `202612210047_subscription_payment_requests.sql` — accepts PKR payment-reference submissions for Basic/Pro plan requests using JazzCash, Easypaisa or bank transfer.

Apply these only after reviewing the existing migration chain and validating the exact schema/functions in a disposable staging project. The owner-registration migration depends on the existing group/business/branch/settings tables and membership helpers. Device licensing depends on the `business_subscriptions` table from migration 045. Payment requests depend on the business-admin helper and are intentionally read-only to business clients except for the validated submission RPC.

**Important payment limitation:** payment-reference submission is not a payment gateway integration. Merchant credentials, verified payment instructions, plan prices and a trusted platform-side approval workflow are not configured. A payment request stays `pending`; never manually trust a customer-entered reference or allow a browser client to activate a paid subscription. Payment approval and subscription activation must be implemented in a trusted server-side operator workflow and verified against the actual JazzCash/Easypaisa/bank transaction before use.

## Trusted subscription payment review (staged)

Migration `202612210048_secure_subscription_review.sql` and Edge Function `review-subscription-payment` add a server-only review path:

- The Edge Function verifies the caller's access token against Supabase Auth and requires the immutable `app_metadata.platform_admin = true` claim.
- The database review RPC is executable only by `service_role`, checks the same trusted operator identity in `auth.users.raw_app_meta_data`, locks the payment row, and accepts only a still-pending request.
- Approval requires the trusted operator to enter the independently verified transaction amount (which must match the submitted PKR amount), subscription period (1–3660 days), and device allowance (1–100). It activates the requested Basic/Pro plan and extends from the end of an existing active period; rejection never activates a plan.
- Paid subscriptions now have explicit period start/end timestamps. Device activation rejects an expired paid period.

This is **not ready for live use** until a trusted Al Syed Group platform operator is explicitly designated and receives `platform_admin=true` through a secure Auth Admin/service-role process. Never set this claim from browser metadata or business-owner membership. The operator must independently verify the actual JazzCash/Easypaisa/bank transaction before approving; this workflow does not connect to payment gateways or verify a reference automatically. Keep the function undeployed and migration unapplied until the operator identity, final plan prices, and payment verification procedure are approved.

## Live migration-history reconciliation required (read-only audit, 2026-12-21)

A read-only comparison of the connected Supabase migration ledger and this branch found a migration-history mismatch that must be resolved before using the Supabase CLI against the live project:

- The live `supabase_migrations.schema_migrations` ledger contains 39 records; this branch currently contains 73 SQL migration files.
- Live ledger versions are recorded as 14-digit execution timestamps, while the current repository uses a mixture of shorter sequence-style filename prefixes and longer prefixes. The local filename prefixes do not directly match the live version values.
- The live ledger includes an applied record named `202612210041_capture_transaction_stock_movements` (version `20261221065015`), but that historical SQL file is not present in this branch. The live ledger also records `202612210041_capture_all_stock_movements` separately.
- Several live records use historical names that differ from current local filenames. The migration ledger stores the applied SQL statements, so the historical source can be compared without changing production.

**Safety rule:** do not run `supabase db push`, migration repair, or any production migration until every live record is mapped to its exact source SQL and the local/remote version strategy is reconciled. Do not mark migrations as applied or delete history just to make the lists look aligned. Use a disposable staging database and a verified restorable backup before any production rollout.

This audit was read-only. It did not change the live schema, migration history, data, or deployment.
