-- Enforce subscription entitlement at the database write boundary.
-- Existing businesses without a subscription row at rollout are explicitly grandfathered.
-- New businesses missing a subscription record are denied operational writes.
alter table public.business_subscriptions
  add column if not exists legacy_grandfathered boolean not null default false;

insert into public.business_subscriptions (
  business_id, plan_code, status, trial_started_at, trial_ends_at,
  max_devices, legacy_grandfathered
)
select b.id, 'basic', 'active', pg_catalog.now() - interval '14 days',
       pg_catalog.now(), 1, true
from public.businesses b
left join public.business_subscriptions s on s.business_id = b.id
where s.business_id is null
on conflict (business_id) do nothing;

create or replace function public.clear_legacy_grandfathering_on_paid_period()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  -- A platform suspension is reversible: preserve legacy entitlement so
  -- reactivation restores the existing shop without granting new free time.
  -- A recorded paid period permanently replaces grandfathering.
  if new.status in ('expired', 'cancelled', 'trialing')
     or (new.current_period_ends_at is not null
         and new.current_period_ends_at is distinct from old.current_period_ends_at) then
    new.legacy_grandfathered := false;
  end if;
  return new;
end;
$function$;

revoke all on function public.clear_legacy_grandfathering_on_paid_period()
  from public, anon, authenticated;
drop trigger if exists clear_legacy_grandfathering_on_paid_period on public.business_subscriptions;
create trigger clear_legacy_grandfathering_on_paid_period
  before update of status, current_period_ends_at, legacy_grandfathered
  on public.business_subscriptions
  for each row execute function public.clear_legacy_grandfathering_on_paid_period();

create or replace function public.enforce_active_business_subscription_for_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row jsonb;
  v_business_id uuid;
  v_status text;
  v_trial_ends_at timestamptz;
  v_current_period_ends_at timestamptz;
  v_legacy_grandfathered boolean;
  v_old_business_id uuid;
  v_new_business_id uuid;
begin
  if tg_op = 'DELETE' then
    v_row := pg_catalog.to_jsonb(old);
  else
    v_row := pg_catalog.to_jsonb(new);
  end if;

  v_business_id := nullif(
    coalesce(
      v_row ->> 'business_id',
      case when tg_table_name = 'businesses' then v_row ->> 'id' end
    ),
    ''
  )::uuid;
  if v_business_id is null then
    raise exception 'Business ownership is required for this operation'
      using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' then
    v_old_business_id := nullif(
      coalesce(
        pg_catalog.to_jsonb(old) ->> 'business_id',
        case when tg_table_name = 'businesses' then pg_catalog.to_jsonb(old) ->> 'id' end
      ),
      ''
    )::uuid;
    v_new_business_id := nullif(
      coalesce(
        pg_catalog.to_jsonb(new) ->> 'business_id',
        case when tg_table_name = 'businesses' then pg_catalog.to_jsonb(new) ->> 'id' end
      ),
      ''
    )::uuid;
    if v_old_business_id is distinct from v_new_business_id then
      raise exception 'A record cannot be moved between businesses'
        using errcode = 'P0001';
    end if;
  end if;

  -- SECURITY DEFINER is essential: staff cannot read subscription metadata under RLS,
  -- but their writes must still be checked against the real subscription row.
  select s.status, s.trial_ends_at, s.current_period_ends_at, s.legacy_grandfathered
    into v_status, v_trial_ends_at, v_current_period_ends_at, v_legacy_grandfathered
  from public.business_subscriptions s
  where s.business_id = v_business_id;

  if not found then
    raise exception 'Business subscription record is missing. Contact Al Syed support.'
      using errcode = 'P0001';
  end if;

  if (v_legacy_grandfathered and v_status = 'active')
     or (v_status = 'trialing' and v_trial_ends_at > pg_catalog.now())
     or (v_status = 'active' and v_current_period_ends_at > pg_catalog.now()) then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  raise exception 'Business subscription is not active. Renew the plan to continue.'
    using errcode = 'P0001';
end;
$function$;

revoke all on function public.enforce_active_business_subscription_for_write()
  from public, anon, authenticated;

do $attach_entitlement_guards$
declare
  v_table text;
  v_relation regclass;
  v_tables text[] := array[
    'business_transaction_requests',
    'cash_ledger_entries',
    'cash_register_closings',
    'cash_register_transactions',
    'customer_store_credit_transactions',
    'customer_store_credits',
    'customers',
    'expenses',
    'product_categories',
    'products',
    'purchase_items',
    'purchases',
    'sale_items',
    'sale_payments',
    'sales',
    'sales_exchange_items',
    'sales_exchanges',
    'sales_return_items',
    'sales_returns',
    'stock_movements',
    'stock_transfers',
    'supplier_payment_allocations',
    'supplier_payment_events',
    'supplier_payments',
    'suppliers',
    'voucher_redemptions',
    'vouchers'
  ];
begin
  foreach v_table in array v_tables loop
    v_relation := pg_catalog.to_regclass(pg_catalog.format('public.%I', v_table));
    if v_relation is not null and exists (
      select 1 from pg_catalog.pg_attribute a
      where a.attrelid = v_relation
        and a.attname = 'business_id'
        and not a.attisdropped
    ) then
      execute pg_catalog.format(
        'drop trigger if exists enforce_active_business_subscription on public.%I',
        v_table
      );
      execute pg_catalog.format(
        'create trigger enforce_active_business_subscription
         before insert or update or delete on public.%I
         for each row execute function public.enforce_active_business_subscription_for_write()',
        v_table
      );
    end if;
  end loop;
end;
$attach_entitlement_guards$;

drop trigger if exists enforce_active_business_subscription on public.businesses;
create trigger enforce_active_business_subscription
  before update or delete on public.businesses
  for each row execute function public.enforce_active_business_subscription_for_write();

comment on column public.business_subscriptions.legacy_grandfathered is
  'True only for businesses that existed before subscription rollout and had no subscription row; preserved during reversible platform suspension and cleared when a paid period is recorded or entitlement is explicitly expired/cancelled.';
comment on function public.enforce_active_business_subscription_for_write() is
  'SECURITY DEFINER trigger blocks operational writes after trial or paid expiry, including staff writes hidden from subscription RLS. Billing, membership/security recovery and device-management tables are excluded.';
