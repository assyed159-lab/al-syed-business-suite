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
