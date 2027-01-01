# Controlled production release runbook

**Status: owner-approved coordinated release; execution is blocked only by the mandatory verified-backup and owner-controlled Supabase configuration gates below. No production release has yet been performed.**

This runbook coordinates the combined owner-registration, Platform Admin, subscription, device-licensing, POS and staff-permission candidate stack. Do not execute production steps until the owner explicitly approves the protected rollout.

## Verified pre-release baseline

- Combined candidate branch: `integration/owner-admin-pos-suite-20270101`.
- Full candidate migration chain: 15/15 migrations applied and tested in order in one disposable PostgreSQL 16 database.
- Exact tested code head: `70d1b9a616385090214b534b9edce172fd97fc8f`; 21/21 PR workflows, 527/527 regression tests and 16/16 desktop/mobile browser acceptance tests passed.
- Production migration history last observed at `20261224104622`; candidate migrations are not applied.
- Production Edge Functions last observed: `business-agent` and `invite-branch-staff`. The six candidate owner/admin/device functions below are not deployed.
- Offline checkout remains disabled. Laptop camera scanning remains disabled; mobile POS and Inventory scanning are retained.

## Mandatory pre-migration backup gate

Supabase's current backup documentation states that scheduled daily backups are automatic for Pro, Team and Enterprise projects; Free projects must create and retain their own off-site exports. The connected project metadata does not expose a verifiable restore point, and this session has no database-dump/restore capability. Therefore backup availability and restorability are **not yet verified**. Do not apply the candidate migrations until this gate is complete.

For a zero-cost logical export, use the official Supabase CLI backup procedure from a trusted local machine with Docker Desktop installed. Obtain the database connection string from the Supabase Dashboard **Connect** panel. Do not paste the password or connection string into chat, GitHub, issue comments, or the frontend. Keep the connection string in a local environment variable and use it only in the local terminal.

Create separate off-site files for roles, schema, and data using the official CLI commands:

Windows PowerShell (the user's current desktop environment):

```powershell
# Mask the connection string while entering it; it is held only in this terminal session.
$secure = Read-Host "Database connection string" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }

try {
  supabase db dump --remote="$env:DATABASE_URL" -f roles.sql --role-only
  supabase db dump --remote="$env:DATABASE_URL" -f schema.sql
  supabase db dump --remote="$env:DATABASE_URL" -f data.sql --use-copy --data-only
}
finally { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue }
```

On macOS/Linux, set `DATABASE_URL` in the local shell and run the same three commands with `--remote="$DATABASE_URL"`. Confirm the CLI's printed `Target:` identifies the intended production project before accepting the resulting files. Do not use a bare `--remote` unless the project link has independently been verified.

Keep these exports encrypted and private; do not commit them to Git. Confirm all three files are non-empty and retained outside the project.

**Critical scope limitation:** the current Supabase CLI documentation confirms that `db dump` deliberately excludes Supabase-managed schemas, including `auth`, `storage`, and extension-created schemas. Therefore these three SQL exports do **not** back up Auth identities/password hashes/MFA/refresh tokens, Storage objects/buckets, or extension-managed data. They also omit migration history and Vault secrets, plus relevant managed-schema customizations such as custom Auth/Storage triggers and policies. Inventory these separately and preserve/recover them using supported Supabase Dashboard/API procedures; never assume they are contained in `schema.sql` or `data.sql`. If a supported zero-cost export/restore path for a required component cannot be verified, record that as an unresolved recovery gap and do not proceed with production migrations.

A backup is not considered a verified recovery plan until the exported Postgres roles/schema/data have been restored into a disposable local Supabase/Postgres environment and core public table counts, RLS policies, triggers, functions, extensions and grants have been checked. Separately verify the Auth identity/configuration recovery plan and Storage bucket/object recovery plan to the extent those components are used. Do not create a paid Supabase branch or project for this verification.

**Current status:** backup not verified; no migration has been applied. This is a safety prerequisite, not a request for another approval.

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

Only after the verified backup/recovery plan and all required owner-controlled Supabase configuration are complete:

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

## Current owner approval and execution boundary

The owner explicitly approved the coordinated production rollout on 2027-01-01. That approval is recorded in `PROJECT_STATUS.md` and PR #271. The PR remains Draft/unmerged while the mandatory backup/recovery gate and owner-controlled Auth/secrets configuration are completed. Do not apply any candidate migration or deploy candidate functions until those prerequisites are verified. No candidate migrations, candidate Edge Functions, Auth settings, secrets, payment/subscription/stock/financial data or paid services have been changed.
