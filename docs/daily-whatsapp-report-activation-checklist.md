# Daily WhatsApp report — owner activation checklist

The report settings screen and server-side sender are implemented in the integration branch. Delivery is intentionally disabled until the owner completes the external Meta setup and approves production activation.

## Before activation

1. In Meta Business Manager, verify the business and connect an approved WhatsApp Business phone number.
2. Create and obtain approval for a WhatsApp message template intended for the daily business report. It must contain exactly one body text variable because the sender supplies one preformatted report value.
3. Record the approved template's exact name, language code, and the WhatsApp Phone Number ID.
4. Generate a server-side WhatsApp Cloud API access token with only the required WhatsApp messaging permissions. Do not paste it into GitHub, source files, SQL, or this document.
5. Confirm the owner recipient number in international digits format, including Pakistan country code 92 and without a leading plus sign or spaces.

## Supabase setup (only after explicit release approval)

1. Review and apply the migration `20261222100000_daily_whatsapp_report_backend.sql` only after the full PR migration chain has been reviewed and approved.
2. Deploy `daily-whatsapp-report` with JWT verification enabled. The function independently requires the service-role key in both the `apikey` and Bearer authorization headers, so the scheduler must use the exact service-role secret held server-side.
3. Add these Edge Function secrets through Supabase Dashboard → Edge Functions → Secrets:
   - `WHATSAPP_PHONE_NUMBER_ID`
   - `WHATSAPP_ACCESS_TOKEN`
   - `WHATSAPP_DAILY_REPORT_TEMPLATE`
   - `WHATSAPP_TEMPLATE_LANGUAGE` (optional; defaults to `en_US`)
   - `WHATSAPP_GRAPH_API_VERSION` (optional; defaults to `v27.0`)
4. Enable `pg_cron` and `pg_net` only after confirming they are available for this project and the owner approves the change.
5. Store the scheduler invocation URL and service-role credential in Supabase Vault. Never place the service-role key in a public table, frontend setting, GitHub file, or SQL migration literal.
6. Create a scheduler that invokes the Edge Function frequently enough to honor each business's saved Pakistan send time. The function itself checks `Asia/Karachi` time and claims each business/date exactly once; overlapping invocations are protected by the atomic claim and unique business/date delivery record.
7. Test with one owner-controlled recipient first. Verify the provider message ID and the delivery row status before enabling other shops.

## Safety and rollback

- Keep the owner setting disabled until the sender, approved template, scheduler, and one-recipient test are verified.
- A failed send is retried at most three times with a five-minute delay. Investigate the provider error before manually retrying.
- Disable the scheduler first to stop new sends. Then disable the business setting or remove the Vault scheduler credential as appropriate.
- Do not log or expose access tokens, phone credentials, customer data, or full report payloads.
- No migration, extension, Edge Function deployment, scheduler, secret, or WhatsApp message is created by this checklist.

## Current state

- UI, RLS-protected settings, delivery ledger, atomic claim RPC, report aggregation and sender are implemented and tested in PR #13.
- Production migration is not applied.
- Edge Function is not deployed.
- Meta sender and approved template are not configured.
- `pg_cron` and `pg_net` are available but not installed in the current project.
- No automatic WhatsApp delivery has been activated.
