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


## Subscription, device licensing and payment review rollout

The subscription feature is a separate, staged migration chain. PR #201 is stacked on the owner-registration/trial work in PR #200; merge/review the parent first, then apply and validate this complete chain in a disposable Supabase staging project:

1. `202612270001_owner_self_registration_trial.sql` — from PR #200; verified-email owner provisioning and a single 14-day trial.
2. `202612270002_business_device_licensing.sql` — installation-scoped device activations and server-enforced device limits.
3. `202612270003_subscription_payment_requests.sql` — owner/admin PKR requests for JazzCash, Easypaisa, and bank transfer.
4. `202612270004_secure_subscription_review.sql` — service-role-only payment approval, paid period dates, and expired paid-device activation guard.
5. `202612270005_enforce_active_business_entitlements.sql` — database write guards after trial/paid expiry.
6. `202612270006_additional_paid_shop_licensing.sql` — group-owner creation of separately licensed additional shops; new shops start pending with no second free trial and become operational only after payment approval.

**Do not apply this chain to production until the full chain passes in a disposable staging project and the owner explicitly authorizes rollout.** The PostgreSQL CI fixture is synthetic and is not a substitute for testing the actual Supabase Auth schema, RLS, PostgREST, Storage, and Edge Runtime.

### Subscription review Edge Function

Deploy `review-subscription-payment` only after the migrations are applied and a trusted platform administrator has been formally designated. Configure server-side Edge Function secrets:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never expose this key to the browser.
- `APP_ALLOWED_ORIGINS` — comma-separated exact application origins, including the production GitHub Pages origin and any approved staging origin.

- `APP_AUTH_REDIRECT_URL` — exact application URL used after an owner accepts a manual-shop invitation. For the current GitHub Pages app use `https://assyed159-lab.github.io/al-syed-business-suite/`; add the exact URL to Supabase Auth redirect allowlist. The Edge Function rejects redirects whose origin is not in `APP_ALLOWED_ORIGINS`.

The Edge Function revalidates the operator with Supabase Auth and requires immutable `app_metadata.platform_admin = true`. The database review RPC independently requires a service-role JWT and verifies that the reviewer ID belongs to a user with that immutable app metadata. Do not set this flag in `user_metadata`, do not expose an admin toggle in the client, and do not designate an operator without explicit owner authorization.

### Payment and pricing limitations

- Payment submission is a manual reference workflow, not a JazzCash/Easypaisa/bank gateway integration.
- The app currently does not contain official plan prices, merchant IDs, wallet numbers, or bank account details. Do not instruct shops to transfer funds until Al Syed Group has supplied and published verified payment instructions and plan prices.
- A request stays pending until an authorized platform administrator independently verifies the transaction in the provider/bank record and enters the exact received amount, subscription duration, and device allowance.
- Client roles cannot approve payments or directly edit subscription/device records.
- Cash-in-person payment is intentionally not offered until an official receipt and collection workflow exists.

### Required staging checks

- Test unconfirmed owner signup creates no group/business; confirming the email creates exactly one group, business, owner/admin memberships, Main Branch, PKR settings, and 14-day trial.
- Test the owner trigger after the entitlement guard migration is installed; the initial business INSERT must work while later expired-business updates/deletes are blocked. Test additional shop creation by a group owner, no free trial, idempotent retries, unauthorized group denial, pending device/write denial, and activation only after a verified payment.
- Test same-device staff login, new-device admin-only activation, concurrent slot contention, deactivation after expiry, and device-limit enforcement.
- Test payment duplicate references, amount mismatch, rejected requests, duplicate approval, approved period extension, and renewal after expiry.
- Test Edge Function origin allowlist, expired/invalid sessions, non-platform-admin denial, pending-list isolation, service-role secret handling, and actual cold start.
- Verify operational table schemas all include the business key expected by the entitlement trigger before applying it.
- Confirm the production platform admin, official plan prices, and payment account instructions separately before any live activation.

**Current status:** These files are in a draft PR only. No production migrations, Edge Function deployments, Auth metadata, subscriptions, device activations, payment records, or business data have been changed.

### Platform-admin cash shop registration (draft feature)
Migration `202612270007_platform_manual_shop_registration.sql` adds a private registry and service-role-only provisioning/license RPCs. The trusted review Edge Function invites the customer by email, provisions a paid active shop only after the operator confirms cash receipt, and supports later suspend/reactivate with a new duration and device cap. The customer sets their own password through the Auth invitation; the app never collects or stores passwords. The operator must already have immutable `app_metadata.platform_admin=true`. Apply only in isolated Supabase staging after reviewing Auth invitation redirects and rollback behavior; never test against production.
#### Invitation acceptance in the app

The client recognizes Supabase Auth invitation/recovery callbacks (type=invite or type=recovery) from the URL fragment and validates the access token against Auth without persisting an app session yet. It asks the customer to choose and confirm a new password, sends that password directly to the authenticated Supabase Auth user endpoint, and only then establishes the authorized shop/device session. The password and pending invitation tokens are not stored in app tables or browser preferences. The callback fragment remains available if session establishment fails and is removed only after password update and session establishment succeed. Duplicate React Strict Mode effect execution shares one in-flight callback operation. CI covers invitation/recovery/signup token parsing, callback errors, password setup routing, no premature session persistence, and the authenticated password update contract.

Live staging must still verify the actual email template, invite token format, redirect allowlist, customer password setup, and first authorized login before production rollout.