# Deployment portability

The production GitHub Pages deployment keeps the repository subpath as its default:

```text
VITE_BASE_PATH=/al-syed-business-suite/
```

When the app is eventually hosted at the root of a custom domain or an owned server, build it with:

```text
VITE_BASE_PATH=/
```

For example, set `VITE_BASE_PATH=/` in that hosting platform's build environment before running `npm run build`. The Vite asset base and PWA manifest start URL/scope use the same normalized value, so the app does not need source-code edits just to move from the GitHub Pages subpath to a domain root.

If the future host uses a subdirectory, set that path with leading and trailing slashes, such as `VITE_BASE_PATH=/suite/`.

## Backend endpoint configuration

The current Supabase project remains the default. For a future Supabase project, set these build-time values:

```text
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-new-project-anon-or-publishable-key
```

These are public client configuration values. Never put a Supabase `service_role` key or any other server secret in a `VITE_*` variable or browser bundle.

Changing these values only points the frontend at a different backend; it does not copy data or migrate database schema, Auth users, storage objects, Edge Functions, secrets, email settings, or scheduled jobs. Those require a separate planned migration with verified backups, tenant/RLS checks, and a controlled cutover. No hosting, domain, paid service, or production Supabase setting is changed by this configuration.


## Supabase Auth and Edge Function settings for a future domain

Both current Edge Functions (`business-agent` and `invite-branch-staff`) use the server-side `APP_ALLOWED_ORIGINS` secret and fail closed when a browser origin is not on the allowlist. Before switching the app to a new domain, set the exact origins in the Supabase Edge Function secrets, for example:

```text
APP_ALLOWED_ORIGINS=https://yourdomain.com,https://www.yourdomain.com,https://assyed159-lab.github.io
STAFF_INVITE_REDIRECT_URL=https://yourdomain.com/
```

Keep only origins actually used; include the current GitHub Pages origin during a transition if both sites must work. Do not use a wildcard origin. Configure the matching Supabase Auth Site URL and allowed redirect URLs in the Supabase Auth dashboard, and test sign-in, email confirmation, password recovery, and staff invitations before changing the live link.

These values belong in Supabase's server-side function secrets / Auth settings, never in `VITE_*` browser variables. A future Supabase project also needs the functions redeployed with JWT verification enabled and its required server-side secrets configured. Never expose the service-role key in the frontend.

## Safe migration order

1. Take and verify database and storage exports; record Auth users, redirect settings, Edge Functions, secrets, and scheduled jobs.
2. Provision the destination backend and apply reviewed migrations in order; validate tenant isolation, branch access, and financial totals in staging.
3. Copy and reconcile data, Auth identities, and storage objects; verify counts and sample records before cutover.
4. Build the frontend with the new public Supabase URL/key and target base path; configure Auth URLs and exact Edge Function origin allowlists.
5. Test login, invitations, POS, inventory, backup/restore, and role permissions on the new host.
6. Cut over only after owner approval and a rollback plan. Keep the old project intact until reconciliation and acceptance are complete.

Changing frontend environment variables alone is not a backend migration and must never be treated as copying or protecting business data.
