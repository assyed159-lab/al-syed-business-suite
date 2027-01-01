create or replace function public.hash_business_device_token(p_token text)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_hash text;
begin
  if p_token is null or length(p_token) <> 64 then
    raise exception 'Invalid device token' using errcode = '22023';
  end if;
  if pg_catalog.to_regprocedure('extensions.digest(bytea,text)') is not null then
    execute 'select pg_catalog.encode(extensions.digest(pg_catalog.convert_to($1, ''UTF8''), ''sha256''), ''hex'')'
      into v_hash using p_token;
  elsif pg_catalog.to_regprocedure('public.digest(bytea,text)') is not null then
    execute 'select pg_catalog.encode(public.digest(pg_catalog.convert_to($1, ''UTF8''), ''sha256''), ''hex'')'
      into v_hash using p_token;
  else
    raise exception 'SHA-256 database extension is unavailable' using errcode = '55000';
  end if;
  return v_hash;
end;
$function$;
revoke all on function public.hash_business_device_token(text) from public, anon, authenticated;
grant execute on function public.hash_business_device_token(text) to service_role;

-- Stage enforcement separately from schema/client rollout. Existing shops keep
-- their current write path until every active browser has received the token-aware
-- client and the owner explicitly enables enforcement after acceptance.
create table if not exists public.business_device_session_enforcement (
  id boolean primary key default true check (id = true),
  is_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.business_device_session_enforcement(id, is_enabled)
values (true, false)
on conflict (id) do nothing;
alter table public.business_device_session_enforcement enable row level security;
revoke all on public.business_device_session_enforcement from public, anon, authenticated;
grant all on public.business_device_session_enforcement to service_role;

-- Bind each authenticated browser/PWA installation to a server-issued token.
-- The existing activation table owns device-slot limits; this table owns session proof.
create table if not exists public.business_device_tokens (
  business_id uuid not null,
  device_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique check (length(token_hash) = 64),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (business_id, device_id),
  foreign key (business_id, device_id)
    references public.business_device_activations(business_id, device_id) on delete cascade
);
alter table public.business_device_tokens enable row level security;
revoke all on public.business_device_tokens from public, anon, authenticated;
grant all on public.business_device_tokens to service_role;

-- Keep an already licensed device usable for sign-in and renewal after expiry.
-- Expiry blocks new device slots and all operational writes, not access to recovery.
create or replace function public.activate_business_device(
  p_business_id uuid,
  p_device_id uuid,
  p_device_name text default 'Web browser'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscription public.business_subscriptions%rowtype;
  v_activation public.business_device_activations%rowtype;
  v_active_count integer;
  v_license_valid boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_business_id is null or p_device_id is null then
    raise exception 'Business and device identifiers are required' using errcode = '22023';
  end if;
  if not public.is_business_member(p_business_id) then
    raise exception 'Business membership required' using errcode = '42501';
  end if;

  select * into v_subscription
  from public.business_subscriptions
  where business_id = p_business_id
  for update;
  if not found then
    raise exception 'Business subscription record is missing. Contact Al Syed support.'
      using errcode = 'P0001';
  end if;

  select * into v_activation
  from public.business_device_activations
  where business_id = p_business_id and device_id = p_device_id;

  -- Reuse an existing slot even after expiry so the owner can sign in, inspect
  -- billing status, and recover the shop. The entitlement trigger still blocks writes.
  if found then
    if v_activation.is_active then
      update public.business_device_activations
      set last_seen_at = pg_catalog.now(),
          device_name = left(coalesce(nullif(pg_catalog.btrim(p_device_name), ''), 'Web browser'), 80)
      where id = v_activation.id;
      return jsonb_build_object('success', true, 'licensed', true, 'device_id', p_device_id, 'reused', true);
    end if;
    raise exception 'This installation was revoked. Use a new installation or contact Al Syed support.'
      using errcode = 'P0001';
  end if;

  v_license_valid :=
    (v_subscription.legacy_grandfathered and v_subscription.status = 'active')
    or (v_subscription.status = 'trialing' and v_subscription.trial_ends_at > pg_catalog.now())
    or (v_subscription.status = 'active' and v_subscription.current_period_ends_at > pg_catalog.now());
  if not v_license_valid then
    raise exception 'Business subscription is not active. Renew the plan to activate a new device.'
      using errcode = 'P0001';
  end if;

  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business owner/admin can activate a new device' using errcode = '42501';
  end if;

  select count(*)::integer into v_active_count
  from public.business_device_activations
  where business_id = p_business_id and is_active = true;
  if v_active_count >= v_subscription.max_devices then
    raise exception 'Device limit reached. Deactivate an old device or add a license.'
      using errcode = 'P0001';
  end if;

  insert into public.business_device_activations(
    business_id, device_id, device_name, activated_by, activated_at, last_seen_at, is_active
  ) values (
    p_business_id, p_device_id,
    left(coalesce(nullif(pg_catalog.btrim(p_device_name), ''), 'Web browser'), 80),
    auth.uid(), pg_catalog.now(), pg_catalog.now(), true
  )
  on conflict (business_id, device_id) do update set
    device_name = excluded.device_name,
    activated_by = excluded.activated_by,
    activated_at = pg_catalog.now(),
    last_seen_at = pg_catalog.now(),
    is_active = true;

  return jsonb_build_object('success', true, 'licensed', true, 'device_id', p_device_id, 'reused', false);
end;
$function$;
revoke all on function public.activate_business_device(uuid,uuid,text) from public, anon;
grant execute on function public.activate_business_device(uuid,uuid,text) to authenticated;

create or replace function public.enforce_business_device_session_token()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row jsonb;
  v_business_id uuid;
  v_token text;
  v_token_hash text;
  v_enforcement_enabled boolean;
begin
  select is_enabled into v_enforcement_enabled
  from public.business_device_session_enforcement
  where id = true;
  if not found then
    raise exception 'Device session enforcement configuration is missing' using errcode = '55000';
  end if;
  if not v_enforcement_enabled then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then v_row := pg_catalog.to_jsonb(old);
  else v_row := pg_catalog.to_jsonb(new);
  end if;
  v_business_id := nullif(coalesce(
    v_row ->> 'business_id',
    case when tg_table_name = 'businesses' then v_row ->> 'id' end
  ), '')::uuid;
  if v_business_id is null then
    raise exception 'Business ownership is required for this operation' using errcode = 'P0001';
  end if;

  begin
    v_token := pg_catalog.substring(
      (nullif(pg_catalog.current_setting('request.headers', true), '')::jsonb) ->> 'x-client-info',
      'device-token=([0-9a-f]{64})'
    );
  exception when others then
    v_token := null;
  end;
  if v_token is null or length(v_token) <> 64 then
    raise exception 'This device is not licensed for this shop. Sign in again or contact the shop administrator.'
      using errcode = 'P0001';
  end if;
  v_token_hash := public.hash_business_device_token(v_token);

  if not exists (
    select 1
    from public.business_device_tokens t
    join public.business_device_activations a
      on a.business_id = t.business_id and a.device_id = t.device_id
    where t.business_id = v_business_id
      and t.user_id = (select auth.uid())
      and t.token_hash = v_token_hash
      and t.revoked_at is null
      and a.is_active = true
  ) then
    raise exception 'This device license is invalid or has been revoked.'
      using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;
revoke all on function public.enforce_business_device_session_token() from public, anon, authenticated;

do $attach_device_session_guards$
declare
  v_table text;
  v_relation regclass;
  v_tables text[] := array[
    'business_transaction_requests','cash_ledger_entries','cash_register_closings',
    'cash_register_transactions','customer_store_credit_transactions','customer_store_credits',
    'customers','expenses','product_categories','products','purchase_items','purchases',
    'sale_items','sale_payments','sales','sales_exchange_items','sales_exchanges',
    'sales_return_items','sales_returns','stock_movements','stock_transfers',
    'supplier_payment_allocations','supplier_payment_events','supplier_payments','suppliers',
    'voucher_redemptions','vouchers'
  ];
begin
  foreach v_table in array v_tables loop
    v_relation := pg_catalog.to_regclass(pg_catalog.format('public.%I', v_table));
    if v_relation is not null and exists (
      select 1 from pg_catalog.pg_attribute a
      where a.attrelid = v_relation and a.attname = 'business_id' and not a.attisdropped
    ) then
      execute pg_catalog.format(
        'drop trigger if exists enforce_business_device_session_token on public.%I', v_table
      );
      execute pg_catalog.format(
        'create trigger enforce_business_device_session_token before insert or update or delete on public.%I for each row execute function public.enforce_business_device_session_token()',
        v_table
      );
    end if;
  end loop;
end;
$attach_device_session_guards$;

drop trigger if exists enforce_business_device_session_token on public.businesses;
create trigger enforce_business_device_session_token
  before update or delete on public.businesses
  for each row execute function public.enforce_business_device_session_token();

create or replace function public.deactivate_business_device(
  p_business_id uuid,
  p_device_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_changed integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_business_id is null or p_device_id is null then
    raise exception 'Business and device identifiers are required' using errcode = '22023';
  end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business owner/admin can deactivate a device' using errcode = '42501';
  end if;

  update public.business_device_activations
  set is_active = false, last_seen_at = pg_catalog.now()
  where business_id = p_business_id and device_id = p_device_id and is_active = true;
  get diagnostics v_changed = row_count;

  update public.business_device_tokens
  set revoked_at = pg_catalog.now(),
      token_hash = public.hash_business_device_token(pg_catalog.md5(pg_catalog.gen_random_uuid()::text) || pg_catalog.md5(pg_catalog.gen_random_uuid()::text))
  where business_id = p_business_id and device_id = p_device_id and revoked_at is null;

  return jsonb_build_object('success', true, 'deactivated', v_changed > 0);
end;
$function$;
revoke all on function public.deactivate_business_device(uuid,uuid) from public, anon;
grant execute on function public.deactivate_business_device(uuid,uuid) to authenticated;

comment on table public.business_device_tokens is
  'Per-user, per-installation server-issued token hashes. Operational writes require both an active installation slot and a matching, non-revoked token.';
