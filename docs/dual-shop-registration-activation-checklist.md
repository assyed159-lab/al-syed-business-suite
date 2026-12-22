# Dual shop registration activation checklist

The dual registration feature is implemented on the integration branch. It is intentionally not activated in production by this change.

## Required platform-owner setup before production use

1. **Designate the first Super Admin account.** The Edge Function accepts only an Auth account whose immutable `app_metadata` contains `"platform_admin": true`. Do not place this flag in user-editable `user_metadata`, and do not grant it to ordinary shop owners. The current live Auth project has no account with this flag, so the platform owner must explicitly designate the correct login account.
2. **Allow the app redirect URL.** In Supabase Dashboard → Authentication → URL Configuration, add:
   `https://assyed159-lab.github.io/al-syed-business-suite/`
   to the allowed redirect URLs.
3. **Configure reliable SMTP delivery.** In Authentication → SMTP Settings, connect the chosen transactional email provider and verify the sender domain. Supabase's built-in Auth mail service has restrictive production sending limits; Free projects created on or after June 3, 2026 also need custom SMTP (or an Auth Send Email hook / plan upgrade) before hosted email templates can be edited.
4. **Configure the invitation email.** Apply the Invite User, Confirm Signup and Reset Password HTML templates in [supabase-auth-email-templates.md](./supabase-auth-email-templates.md). Invitation links expire after the Email OTP Expiration setting (one hour by default); the dashboard can resend a pending invite or send a password-setup recovery link to an owner who confirmed email but has not signed in.
5. **Deploy the `admin-shop-management` Edge Function** after the migration is approved and applied. It uses the existing server-side `SUPABASE_SERVICE_ROLE_KEY` secret; never add that secret to browser/Vite environment variables.
6. If the redirect default needs to change, set `MANUAL_SHOP_INVITE_REDIRECT_URL` as an Edge Function secret to the exact allowed application URL.

## Registration behavior

- Online owner signups continue through the existing `provision_new_business_owner` Auth trigger and receive `registration_source='online'`.
- Manual registrations use a Supabase Auth invitation with `onboarding_type='manual_shop_owner'`; the existing online signup trigger deliberately does not provision that account.
- The service-role-only database RPC creates the group, business, owner memberships, Main Branch, PKR settings, active paid subscription, approved offline payment and audit event in one database transaction.
- The owner sets their own password through the one-time invitation link. No permanent password is generated or emailed.
- The browser handles invitation and signup confirmation tokens before restoring any existing saved session, so a link also works when opened in a browser already signed into another account.
- Exact registration and admin-action retries replay the original result. Changed payloads using the same request ID are rejected.
- Legacy businesses without subscription rows remain grandfathered; the Super Admin can suspend them and restore their original grandfathered access, or create a paid subscription through renewal.

## Production safety

- This branch has not applied migrations to the live database, deployed the Edge Function, changed Auth app metadata, or sent a customer invitation.
- Keep PR #13 draft until the owner confirms the Super Admin account, SMTP/email setup and production activation window.
