# Staff invitation setup and acceptance

This runbook applies to the candidate staff-invitation flow. It does not mean the Edge Function or Auth settings are deployed.

## Owner-controlled Supabase Auth configuration

1. Open the Al Syed Supabase project and go to **Authentication → URL Configuration**.
2. Set the Site URL to the actual app entry URL. For the current GitHub Pages build, that is:
   `https://assyed159-lab.github.io/al-syed-business-suite/`
3. Add that exact URL to the Redirect URLs allowlist. Keep any existing approved URLs that are still in use.
4. Set the Edge Function environment variable `STAFF_INVITE_REDIRECT_URL` to the same app entry URL. If the app moves to a custom domain or a different base path, update both the allowlist and function setting together.
5. Confirm the existing Supabase Auth email delivery configuration can send an invitation to a test mailbox. Do not enable a paid SMTP/provider or upgrade any service without the owner's separate approval.

Do not place the service-role key, device secret, or any other server secret in frontend environment variables.

## Staff invitation acceptance

1. A business Admin invites the staff member's individual email from **Staff & Access Management** and selects the correct branch and least-privilege permissions.
2. The staff member opens the email link on the app's approved URL.
3. The Login page validates the invitation token and displays the verified email as read-only.
4. The staff member chooses and confirms a password (8–128 characters).
5. The app updates the authenticated Supabase Auth user password, then resolves the business/branch membership and establishes the normal session. Invitation/recovery tokens are not persisted as the app session before password setup succeeds.
6. The Admin verifies that the staff member can access only the assigned branch and permitted actions. Do not share the Owner/Admin login.

## Required acceptance before production use

- Use a dedicated test email and an active test branch; do not test with the Owner/Admin account.
- Verify the email link returns to the correct app URL, password setup succeeds, and a fresh login works.
- Verify an inactive branch assignment cannot sign in, and a deactivated staff assignment loses operational access.
- Verify denied actions are rejected by the database/RPC layer, not merely hidden in the UI.
- Verify invite failure cleanup and expired/invalid invitation messaging.
- Record the exact deployed Edge Function version and Auth redirect settings in the release checkpoint.

No production Auth users, invitations, memberships, secrets, or settings are changed by this documentation.
