# Supabase Cloud Backup Export

The Backup & Restore screen provides two separate backup paths:

- **Local Backup** captures data saved in the current browser.
- **Supabase Cloud Export** downloads a JSON archive of the signed-in business's cloud records.

## Scope and access

Cloud export requires an online business-admin session. The client reads only the current business ID, and exposed tables retain their existing Row Level Security policies. The export includes the business profile, business/branch memberships, branches, settings, inventory, sales, returns/exchanges, purchases, customers, suppliers, supplier payment ledgers, vouchers, cash ledgers, stock movements and stock transfers.

The legacy public.supplier_payments table intentionally has no direct client SELECT grant. Its historical rows are read through public.export_legacy_supplier_payments_for_backup, a paginated SECURITY DEFINER RPC that checks auth.uid() and public.is_business_admin(p_business_id). EXECUTE is revoked from PUBLIC and anon and granted only to authenticated. The RPC does not grant table write access.

The export is business-scoped. It does not include business_group_members, the internal idempotency request registry, Supabase Auth accounts/passwords/session tokens, or Supabase Storage files.

## Limits and consistency

- Maximum 100,000 records across the export.
- Maximum 50,000 records per table.
- Maximum 50 MB JSON archive.
- Reads are paginated and are not one database snapshot. Pause sales, purchases, stock transfers and other business writes during export for the most consistent result.

## Restore limitation

The cloud archive has a distinct format and is rejected by the browser-local Restore workflow. It is an export archive, not a one-click Supabase database restore. Keep it in a secure location because it may contain customer and supplier information.

## Migration

The legacy supplier-payment export RPC is created by:

- supabase/migrations/20261222113000_supplier_payments_admin_backup_rpc.sql

GitHub Pages deployment does not apply database migrations. Check the Supabase migration history and apply this migration separately to the intended project before using Cloud Export.
