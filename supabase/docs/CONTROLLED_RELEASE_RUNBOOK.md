# Controlled production release runbook

**Status: preparation only. No production release has been authorized or performed.**

This runbook coordinates the combined owner-registration, Platform Admin, subscription, device-licensing, POS and staff-permission candidate stack. Do not execute production steps until the owner explicitly approves the protected rollout.

## Verified pre-release baseline

- Combined candidate branch: `integration/owner-admin-pos-suite-20270101`.
- Full candidate migration chain: 15/15 migrations applied and tested in order in one disposable PostgreSQL 16 database.
- Exact tested code head: `70d1b9a616385090214b534b9edce172fd97fc8f`; 21/21 PR workflows, 527/527 regression tests and 16/16 desktop/mobile browser acceptance tests passed.
- Production migration history last observed at `20261224104622`; candidate migrations are not applied.
- Production Edge Functions last observed: `business-agent` and `invite-branch-staff`. The six candidate owner/admin/device functions below are not deployed.
- Offline checkout remains disabled. Laptop camera scanning remains disabled; mobile POS and Inventory scanning are retained.

## Owner-controlled Auth preparation

Perform in Supabase Dashboard only after the owner authorizes the release:

1. Open **Authentication → URL Configuration**.
2. Set Site URL to `https://assyed159-lab.github.io/al-syed-business-suite/`.
3. Add the same exact URL to Redirect URLs; preserve any other still-used approved URLs.
4. Verify the existing email delivery setup can deliver invitations to a dedicated test mailbox. Do not configure a paid SMTP provider or upgrade a service without separate cost approval.
5. In **Authentication → Users**, locate the exact verified Al Syed owner account. Add the boolean `platform_admin: true` to **App Metadata**, never User Metadata. Sign out/in to refresh the JWT and verify the Platform Admin workspace. Follow `PLATFORM_ADMIN_BOOTSTRAP.md`.
6. Verify the staff invitation password-acceptance flow with a dedicated test staff identity and branch. Do not share the owner account.

### Password-protection plan constraint

The current production Security Advisor reports leaked-password protection disabled. Current Supabase documentation says the HaveIBeenPwned-backed feature is available on the Pro plan and above. Do not upgrade or incur a charge just to clear this warning. If the existing project plan does not include the feature, record it as a plan-limited residual risk and continue to enforce the app's current password minimums; revisit only with separate owner cost approval.

## Edge Function environment

Set only server-side Edge Function secrets/configuration. Never commit secret values, place them in Vite variables, or expose the service-role key to browser code.

| Name | Required value / rule |
|---|---|
| `APP_ALLOWED_ORIGINS` | `https://assyed159-lab.github.io` (origin only; no path). Set comma-separated origins only if additional approved app origins exist. |
| `OWNER_INVITE_REDIRECT_URL` | `https://assyed159-lab.github.io/al-syed-business-suite/` |
| `STAFF_INVITE_REDIRECT_URL` | Same exact app entry URL as above. |
| `DEVICE_TOKEN_SECRET` | Cryptographically random value, at least 32 characters; generate/store in Supabase secret manager only. Rotation requires users to sign in again. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Standard Supabase Edge Function runtime values; verify availability. Service-role key remains server-side only. |

The redirect URL must exactly match an entry in the Supabase Auth Redirect URLs allowlist. Keep Edge Function JWT verification enabled (`verify_jwt=true`) for these functions; their handlers also validate the user and trusted Platform Admin claim.

## Protected rollout sequence

Only after explicit owner approval and a verified backup/recovery plan:

1. Freeze the release candidate and record the exact PR head. Confirm the production migration history has not changed since preflight.
2. Apply the 15 candidate migrations in timestamp order as one coordinated release. Do not cherry-pick or partially apply the stack:
   - `202612260001_customer_store_credit_module_permissions.sql`
   - `20261228120000_customer_financial_visibility.sql`
   - `202612290001_revoke_unmetered_business_create_rpc.sql`
   - `20261229130000_pos_tax_split_tender_foundation.sql`
   - `20261229130001_pos_tax_return_exchange_accounting.sql`
   - `20261230120000_offline_pos_reconciliation_rpc.sql`
   - `20261230130000_owner_self_registration_trial.sql`
   - `20261230140000_platform_admin_invitation_guard.sql`
   - `20261230150000_manual_subscription_payment_approval.sql`
   - `20261230160000_enforce_active_business_entitlements.sql`
   - `20261230170000_business_device_licensing.sql`
   - `20261230180000_business_device_session_tokens.sql`
   - `20261230190000_platform_shop_status_controls.sql`
   - `20261230200000_platform_provision_existing_owner_shop.sql`
   - `20261231120000_staff_price_discount_default_deny.sql`
3. Configure the server-side values above; do not paste secrets into chat, GitHub, issue comments, or frontend config.
4. Deploy the candidate Edge Functions, with JWT verification enabled:
   - `admin-invite-business-owner`
   - `admin-list-businesses`
   - `admin-provision-existing-business-owner`
   - `admin-activate-business-subscription`
   - `admin-set-business-status`
   - `business-device-license`
5. Deploy the matching tested web-app build only after the database and functions are ready. Preserve the GitHub Pages base path `/al-syed-business-suite/`.
6. Re-run read-only migration history, Security Advisor and Edge Function inventory checks. Confirm only intended functions are active and no secret appears in the client bundle.
7. Complete the real acceptance tests below before calling the product shop-ready.

## Required real acceptance

- Owner invitation: email delivery, exact redirect, confirmation, 14-day trial provisioning, duplicate/idempotent retry.
- Manual cash customer: provision an already-confirmed owner/shop, record payment details, approve payment once, verify idempotent retry and subscription dates.
- Platform Admin: trusted App Metadata claim required; list shops; suspend/reactivate; audit record created; ordinary shop admins denied.
- Staff: individual invitation/password setup, branch-scoped access, inactive staff/branch denied, price/discount default-deny enforced by database/RPC.
- Device licensing: owner activates device, staff can reuse allowed device, device limit enforced, token mismatch/revocation rejected, expired subscription blocks operational writes but allows billing recovery.
- POS: live stock decrement, split tender, tax, duplicate submission/idempotency, returns/refunds/exchanges and ledger consistency.
- Cash Register: opening balances, staff requests, admin approval/rejection, daily closing and stale-ledger fail-closed behavior.
- Verify mobile barcode scanning remains functional. Desktop camera scanner stays disabled. Offline checkout stays disabled unless separately designed, tested and approved.

## Stop conditions

Stop before any production write if the migration history differs from the verified baseline, a migration or function fails, a secret/configuration is unavailable, a paid service or upgrade is required, the backup/recovery plan is not verified, or a security/financial/stock assertion fails. Do not improvise a partial rollout. Record the exact failure and return to isolated testing.

## Current owner approval boundary

Repository tests and documentation do not authorize production writes. The current PR remains Draft/unmerged; no candidate migrations, candidate Edge Functions, Auth settings, secrets, payment/subscription/stock/financial data or paid services have been changed.
