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

This setting changes only the public app base path. It does not migrate Supabase data, storage, authentication, secrets, or backend functions; those require a separate planned migration with verified backups and a controlled cutover. No hosting, domain, paid service, or production Supabase setting is changed by this configuration.
