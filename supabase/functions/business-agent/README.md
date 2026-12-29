# Business Agent

Authenticated, read-only assistant endpoint for Al Syed Business Suite.

## Security
- Keep platform JWT verification enabled.
- Requires a valid Supabase Auth user JWT.
- Resolves the selected active branch first, then verifies the caller's membership in that branch's business using the caller's JWT and existing RLS. Users with multiple business memberships can use the assistant in the selected business without weakening branch isolation.
- Branch staff must have an active assignment to that branch.
- Does not use a service-role key, write to the database, or perform POS/stock/cash actions.
- Advanced AI is optional and disabled by default. It runs only when the owner deliberately sets `ENABLE_PAID_AI=true` and configures `OPENAI_API_KEY` as a Supabase Edge Function secret. A key alone never enables billable calls. Without both settings, the endpoint stays in basic mode.
- Only sends a small allow-listed numeric dashboard summary and the user's question to the optional AI provider. Customer names, phone numbers, addresses, invoice lines, and other PII are not sent.
- Request JSON is streamed with a 16 KB hard body limit before parsing.
- ENABLE_PAID_AI is a platform-wide opt-in, not a per-shop entitlement. Keep it unset until per-business consent, quotas and budget controls are implemented; a configured key alone never enables billable calls.

## Optional AI provider
Advanced AI requires both `ENABLE_PAID_AI=true` and `OPENAI_API_KEY` configured as Supabase Edge Function secrets. The opt-in flag defaults to disabled; configuring a key alone does not enable billable AI calls. Optionally set `OPENAI_MODEL`. Never put the key in browser code, GitHub, or app settings. Without the secret, the endpoint returns a basic assistant mode. The feature is read-only in both modes. Do not enable the platform-wide paid flag for a multi-shop deployment until per-business consent, usage limits and budget controls are in place.

## Local checks
Run the repository Node test suite and deploy with `verify_jwt=true`.
