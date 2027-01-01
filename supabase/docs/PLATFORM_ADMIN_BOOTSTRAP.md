# First trusted Platform Admin setup (owner-controlled)

The Platform Admin workspace is intentionally hidden unless the signed-in user's Supabase Auth **App Metadata** contains the server-controlled boolean claim:

```json
{ "platform_admin": true }
```

Do this once for the verified Al Syed owner account before deploying the Super Admin workspace:

1. Open the Supabase Dashboard for the Al Syed project.
2. Go to **Authentication → Users** and locate the exact owner account by its verified email.
3. Open that user and edit **App Metadata** (not User Metadata).
4. Add the boolean value `"platform_admin": true`, save, then sign out and sign in again so the next JWT contains the updated server-issued claim.
5. Confirm the Platform Admin workspace appears and can load the business directory.

Security requirements:

- Only a project owner with Supabase Dashboard access may perform this bootstrap.
- Never put this claim in User Metadata, browser storage, signup form data, SQL-exposed RPC parameters, or a frontend environment variable.
- Do not add a public bootstrap Edge Function or reusable bootstrap password.
- Keep a record of who authorized the initial claim. Remove the claim from the account if owner access is transferred.
- The Edge Functions independently verify the authenticated user through Supabase Auth and trust only `app_metadata.platform_admin === true`.

This is a manual, owner-controlled release step. No production claim or Auth user was changed by this repository work.
