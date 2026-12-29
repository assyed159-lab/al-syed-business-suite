-- Al Syed Business Suite: read-only owner/subscription/paid-shop rollout preflight.
-- Run in the production SQL editor BEFORE approving any owner, billing,
-- device-licensing, store-credit or POS-tax migration.
-- SELECT-only: this script does not change schema, data, Auth or Storage.

with checks as (
  select 'baseline.businesses.group_id' as check_name,
    case when exists(select 1 from information_schema.columns where table_schema='public' and table_name='businesses' and column_name='group_id') then 'PASS' else 'BLOCKER' end as status,
    'businesses.group_id is required for group-owned shop licensing.' as detail
  union all select 'baseline.business_group_members',
    case when to_regclass('public.business_group_members') is not null then 'PASS' else 'BLOCKER' end,
    'Group owner/manager membership table.'
  union all select 'baseline.business_members',
    case when to_regclass('public.business_members') is not null then 'PASS' else 'BLOCKER' end,
    'Business membership table required by owner onboarding.'
  union all select 'baseline.business_transaction_requests',
    case when to_regclass('public.business_transaction_requests') is not null then 'PASS' else 'BLOCKER' end,
    'Idempotency table required by POS and additional-shop creation.'
  union all select 'baseline.branches_and_memberships',
    case when to_regclass('public.branches') is not null and to_regclass('public.branch_memberships') is not null then 'PASS' else 'BLOCKER' end,
    'Branch and active staff-membership foundations.'
  union all select 'baseline.has_branch_module_access',
    case when to_regprocedure('public.has_branch_module_access(uuid,uuid,text,text,text)') is not null then 'PASS' else 'BLOCKER' end,
    'Module permission helper required by POS/store-credit permission guards.'
  union all select 'licensing.legacy_create_business_rpc',
    case when to_regprocedure('public.create_business(text)') is not null
      and has_function_privilege('authenticated','public.create_business(text)','EXECUTE') then 'BLOCKER'
      else 'PASS' end,
    'Authenticated access to the legacy unmetered create_business(text) RPC must be revoked after the owner-registration and paid-additional-shop flows are installed.'
  union all select 'licensing.create_additional_business_rpc',
    case when to_regprocedure('public.create_additional_business(uuid,text,text,uuid)') is not null then 'PASS' else 'NOT DEPLOYED' end,
    'Group-owner/idempotent paid additional-shop RPC from migration 202612270006.'
  union all select 'licensing.business_subscriptions',
    case when to_regclass('public.business_subscriptions') is not null then 'PASS' else 'NOT DEPLOYED' end,
    'Subscription entitlement table from the owner-registration migration.'
  union all select 'licensing.business_device_activations',
    case when to_regclass('public.business_device_activations') is not null then 'PASS' else 'NOT DEPLOYED' end,
    'Device-license activation table.'
  union all select 'licensing.business_subscription_payments',
    case when to_regclass('public.business_subscription_payments') is not null then 'PASS' else 'NOT DEPLOYED' end,
    'Owner payment-request table; no payment instructions should be published before this is configured and reviewed.'
  union all select 'licensing.platform_manual_shop_registry',
    case when to_regclass('public.platform_manual_shop_registry') is not null then 'PASS' else 'NOT DEPLOYED' end,
    'Private service-role-only manual shop registry.'
  union all select 'store_credit.module_permission_guard',
    case when exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='issue_customer_store_credit' and pg_get_functiondef(p.oid) ilike '%issue_store_credit%')
      and exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='redeem_customer_store_credit' and pg_get_functiondef(p.oid) ilike '%redeem_store_credit%') then 'PASS' else 'BLOCKER' end,
    'Issue/redeem RPCs must enforce the distinct customer-module permissions, not only broad branch create access.'
  union all select 'pos_tax.columns',
    case when exists(select 1 from information_schema.columns where table_schema='public' and table_name='business_settings' and column_name='pos_tax_enabled')
      and exists(select 1 from information_schema.columns where table_schema='public' and table_name='sales' and column_name='tax_amount') then 'PASS' else 'NOT DEPLOYED' end,
    'POS tax foundation migration is not live until both settings and sale accounting columns exist.'
  union all select 'pos.cash_ledger_idempotency_evidence',
    case when to_regclass('public.cash_ledger_entries') is not null
      and exists(select 1 from information_schema.columns where table_schema='public' and table_name='cash_ledger_entries' and column_name='source_event_id')
      and to_regclass('public.sale_payments') is not null then 'PASS' else 'BLOCKER' end,
    'Sale payment to cash-ledger evidence linkage required for safe retry acknowledgement.'
  union all select 'branch.data_integrity',
    case when (
      select count(*) from (
        select p.branch_id,p.business_id from public.products p left join public.branches b on b.id=p.branch_id and b.business_id=p.business_id where p.branch_id is null or b.id is null
        union all select p.branch_id,p.business_id from public.sales p left join public.branches b on b.id=p.branch_id and b.business_id=p.business_id where p.branch_id is null or b.id is null
        union all select p.branch_id,p.business_id from public.purchases p left join public.branches b on b.id=p.branch_id and b.business_id=p.business_id where p.branch_id is null or b.id is null
        union all select p.branch_id,p.business_id from public.customers p left join public.branches b on b.id=p.branch_id and b.business_id=p.business_id where p.branch_id is null or b.id is null
        union all select p.branch_id,p.business_id from public.expenses p left join public.branches b on b.id=p.branch_id and b.business_id=p.business_id where p.branch_id is null or b.id is null
        union all select p.branch_id,p.business_id from public.suppliers p left join public.branches b on b.id=p.branch_id and b.business_id=p.business_id where p.branch_id is null or b.id is null
      ) bad_rows
    )=0 then 'PASS' else 'BLOCKER' end,
    'Zero missing/invalid branch references are required before branch-scoped production changes.'
)
select check_name,status,detail from checks order by
  case status when 'BLOCKER' then 1 when 'NOT DEPLOYED' then 2 when 'PASS' then 3 else 4 end,
  check_name;

-- Separate owner-controlled setting: Supabase Auth leaked-password protection
-- is not visible from SQL. Verify it in Auth settings before public signup.
