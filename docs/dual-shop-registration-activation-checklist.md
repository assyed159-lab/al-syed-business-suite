# Dual shop registration activation checklist

The dual registration feature is implemented on the integration branch. It is intentionally not activated in production by this change.

## Required platform-owner setup before production use

1. **Designate the first Super Admin account.** The Edge Function accepts only an Auth account whose immutable `app_metadata` contains `"platform_admin": true`. Do not place this flag in user-editable `user_metadata`, and do not grant it to ordinary shop owners. The current live Auth project has no account with this flag, so the platform owner must explicitly designate the correct login account.
2. **Allow the app redirect URL.** In Supabase Dashboard → Authentication → URL Configuration, add:
   `https://assyed159-lab.github.io/al-syed-business-suite/`
   to the allowed redirect URLs.
3. **Configure reliable SMTP delivery.** In Authentication → SMTP Settings, connect the chosen transactional email provider and verify the sender domain. Supabase's built-in Auth mail service has restrictive production sending limits; Free projects created on or after June 3, 2026 also need custom SMTP (or an Auth Send Email hook / plan upgrade) before hosted email templates can be edited.
4. **Configure the invitation email.** Apply the Invite User and Confirm Signup HTML templates in [supabase-auth-email-templates.md](./supabase-auth-email-templates.md). Invitation links expire after the Email OTP Expiration setting (one hour by default). The dashboard regenerates an invite/recovery link and sends it through Resend for an owner who has not signed in.
5. **Configure the online activation email sender.** Add `RESEND_API_KEY` and `ALSYED_FROM_EMAIL` as Supabase Edge Function secrets. The sender address must belong to a verified Resend domain. These secrets support both online subscription activation emails and Super Admin invitation/recovery resends. The payment remains approved/active if these secrets are missing, but the response reports `welcome_email_status=not_configured` until configured.
6. **Deploy the `admin-shop-management` and updated `review-subscription-payment` Edge Functions** after the migration is approved and applied. They use the server-side `SUPABASE_SERVICE_ROLE_KEY` secret; never add that secret to browser/Vite environment variables.
7. If the redirect default needs to change, set `MANUAL_SHOP_INVITE_REDIRECT_URL` as an Edge Function secret to the exact allowed application URL.

## Registration behavior

- Online owner signups continue through the existing `provision_new_business_owner` Auth trigger and receive `registration_source='online'`.
- Manual registrations use a Supabase Auth invitation with `onboarding_type='manual_shop_owner'`; the existing online signup trigger deliberately does not provision that account.
- The service-role-only database RPC creates the group, business, owner memberships, Main Branch, PKR settings, active paid subscription, approved offline payment and audit event in one database transaction.
- The owner sets their own password through the one-time invitation link. No permanent password is generated or emailed. If an invitation expires, Super Admin can resend it; if the email was confirmed but the owner never signed in, the dashboard sends a password-setup recovery link.
- The Super Admin payment history exposes pending online requests with their submitted amount and reference. Verify the transaction in the relevant JazzCash/Easypaisa/bank channel before selecting **Verify & Activate** or **Reject**.
- Online payment approval updates the existing subscription and payment rows atomically. The review Edge Function then sends the owner a branded activation email through Resend; payment activation is not rolled back if email delivery is unavailable. Delivery state/error is tracked on the payment row, and the dashboard can safely retry a failed or unconfigured welcome email after the sender is configured.
- The browser handles invitation and signup confirmation tokens before restoring any existing saved session, so a link also works when opened in a browser already signed into another account.
- Exact registration and admin-action retries replay the original result. Changed payloads using the same request ID are rejected.
- Legacy businesses without subscription rows remain grandfathered; the Super Admin can suspend them and restore their original grandfathered access, or create a paid subscription through renewal.

## Production safety

- This branch has not applied migrations to the live database, deployed the Edge Function, changed Auth app metadata, or sent a customer invitation.
- Keep PR #13 draft until the owner confirms the Super Admin account, SMTP/email setup and production activation window.

## Controlled first Super Admin bootstrap

The first platform-admin grant is a separate, owner-authorized operation. The application never grants this role to itself, and browser-editable `user_metadata` is not an authorization source.

- A guarded one-time script is available at `scripts/grant-platform-admin.mjs`. It requires the exact Supabase Auth user UUID and matching confirmed email to be supplied independently, preserves existing `app_metadata`, changes only `app_metadata.platform_admin`, and reads the account back to verify the result.
- Run it only from a trusted local terminal after the platform owner has approved the exact account. Never run it in a browser, CI job, or public/shared computer. Never commit or paste the service-role key.
- In PowerShell, set the environment variables in the current terminal session (do not save them in the repository):
  `$env:SUPABASE_URL = "https://YOUR-PROJECT.supabase.co"`
  `$env:SUPABASE_SERVICE_ROLE_KEY = "<service-role key>"`
  `$env:PLATFORM_ADMIN_USER_ID = "<exact Auth user UUID>"`
  `$env:PLATFORM_ADMIN_EXPECTED_EMAIL = "<same account's confirmed email>"`
  Then run:
  `node scripts/grant-platform-admin.mjs --confirm-platform-admin-bootstrap`
  After success, clear the temporary secrets from that PowerShell session: `Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY,Env:PLATFORM_ADMIN_USER_ID,Env:PLATFORM_ADMIN_EXPECTED_EMAIL,Env:SUPABASE_URL`.
- The script fails closed if the confirmation flag, required values, exact account identity, matching email, or confirmed-email state is missing. It does not read or modify `user_metadata`. It is idempotent for the already-authorized account.
- After successful verification, close the terminal and remove the temporary environment variables. Keep the service-role key server-side; do not add it to Vite variables or GitHub source.
- This script has **not** been run against production. No account has been granted platform-admin access by this change.

