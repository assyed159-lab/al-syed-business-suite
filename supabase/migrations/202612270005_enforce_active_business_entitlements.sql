-- Enforce business subscription entitlements at the database write boundary.
-- Billing and device-recovery tables are deliberately excluded so owners can renew
-- and deactivate an old device after expiry. Businesses without a subscription row
-- remain grandfathered for compatibility with existing installations.

create or replace function public.enforce_active_business_subscription_for_write()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_row jsonb;
  v_business_id uuid;
  v_status text;
  v_trial_ends_at timestamptz;
  v_current_period_ends_at timestamptz;
  v_old_business_id uuid;
  v_new_business_id uuid;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;

  v_business_id := nullif(
    coalesce(
      v_row ->> 'business_id',
      case when tg_table_name = 'businesses' then v_row ->> 'id' end
    ),
    ''
  )::uuid;
  if v_business_id is null then
    raise exception 'Business ownership is required for this operation';
  end if;

  if tg_op = 'UPDATE' then
    v_old_business_id := nullif(
      coalesce(
        to_jsonb(old) ->> 'business_id',
        case when tg_table_name = 'businesses' then to_jsonb(old) ->> 'id' end
      ),
      ''
    )::uuid;
    v_new_business_id := nullif(
      coalesce(
        to_jsonb(new) ->> 'business_id',
        case when tg_table_name = 'businesses' then to_jsonb(new) ->> 'id' end
      ),
      ''
    )::uuid;
    if v_old_business_id is distinct from v_new_business_id then
      raise exception 'A record cannot be moved between businesses';
    end if;
  end if;

  select s.status, s.trial_ends_at, s.current_period_ends_at
    into v_status, v_trial_ends_at, v_current_period_ends_at
  from public.business_subscriptions s
  where s.business_id = v_business_id;

  if not found then
    -- Existing pre-subscription businesses remain grandfathered.
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if (v_status = 'trialing' and v_trial_ends_at > now())
     or (v_status = 'active' and v_current_period_ends_at > now()) then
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
  v_tables text[] := array[
    'branch_memberships',
    'branches',
    'business_members',
    'business_settings',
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
    'supplier_payment_allocations',
    'supplier_payment_events',
    'supplier_payments',
    'suppliers',
    'voucher_redemptions',
    'vouchers'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format(
        'drop trigger if exists enforce_active_business_subscription on public.%I',
        v_table
      );
      execute format(
        'create trigger enforce_active_business_subscription
         before insert or update or delete on public.%I
         for each row execute function public.enforce_active_business_subscription_for_write()',
        v_table
      );
    end if;
  end loop;
end;
$attach_entitlement_guards$;

-- New business creation is performed by the trusted Auth provisioning trigger.
-- Existing businesses may still be edited/deleted only while their plan is active.
drop trigger if exists enforce_active_business_subscription on public.businesses;
create trigger enforce_active_business_subscription
  before update or delete on public.businesses
  for each row execute function public.enforce_active_business_subscription_for_write();

comment on function public.enforce_active_business_subscription_for_write() is
  'Blocks writes to business-owned operational records after trial or paid subscription expiry. Billing, subscription and device-recovery tables are intentionally excluded.';
