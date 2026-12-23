# Business Agent

Authenticated, read-only assistant endpoint for Al Syed Business Suite.

## Security
- Keep platform JWT verification enabled.
- Requires a valid Supabase Auth user JWT.
- Resolves the caller's single business membership and validates the selected active branch using the caller's JWT and existing RLS.
- Branch staff must have an active assignment to that branch.
- Does not use a service-role key, write to the database, or perform POS/stock/cash actions.
- Only sends a small allow-listed numeric dashboard summary and the user's question to the optional AI provider. Customer names, phone numbers, addresses, invoice lines, and other PII are not sent.

## Optional AI provider
Set `OPENAI_API_KEY` as a Supabase Edge Function secret to enable advanced AI responses. Optionally set `OPENAI_MODEL`. Never put the key in browser code, GitHub, or app settings. Without the secret, the endpoint returns a basic assistant mode. The feature is read-only in both modes.

## Local checks
Run the repository Node test suite and deploy with `verify_jwt=true`.
