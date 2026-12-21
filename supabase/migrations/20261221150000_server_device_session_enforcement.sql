-- Issue short-lived server-verifiable sessions for active business device installations.
-- The random installation ID remains a browser/PWA identifier, not a hardware fingerprint.
-- Every authenticated business-owned write must carry a valid session token in x-client-info.
-- Renewal, backup/recovery and device-management functions remain available without this token.

create table if not exists public.business_device_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  foreign key (business_id, device_id)
    references public.business_device_activations(business_id, device_id)
    on delete cascade,
  check (length(token_hash) = 64),
  check (expires_at > created_at)
);

create index if not exists business_device_sessions_active_idx
  on public.business_device_sessions(business_id, user_id, device_id, expires_at)
  where revoked_at is null;

alter table public.business_device_sessions enable row level security;
revoke all on public.business_device_sessions from public, anon, authenticated;

create or replace function public.create_business_device_session(
  p_business_id uuid,
  p_device_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscription public.business_subscriptions%rowtype;
  v_activation public.business_device_activations%rowtype;
  v_token text;
  v_expires_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_device_id is null then
    raise exception 'Business and device identifiers are required';
  end if;
  if not public.is_business_member(p_business_id) then
    raise exception 'Business membership required';
  end if;

  select * into v_subscription
  from public.business_subscriptions
  where business_id = p_business_id;

  if not found then
    return jsonb_build_object('success', true, 'legacy', true);
  end if;

  if not (
    (v_subscription.status = 'trialing' and v_subscription.trial_ends_at > now())
    or
    (v_subscription.status = 'active' and v_subscription.current_period_ends_at > now())
  ) then
    raise exception 'Business subscription is not active. Renew the plan to continue.';
  end if;

  select * into v_activation
  from public.business_device_activations
  where business_id = p_business_id
    and device_id = p_device_id
    and is_active = true
  for update;

  if not found then
    raise exception 'This device is not actively licensed.';
  end if;

  -- Two independent random UUIDs provide 256 bits of opaque bearer-token entropy.
  v_token := replace(gen_random_uuid()::text, '-', '')
          || replace(gen_random_uuid()::text, '-', '');
  v_expires_at := now() + interval '10 minutes';

  delete from public.business_device_sessions
  where business_id = p_business_id
    and device_id = p_device_id
    and (expires_at <= now() or (revoked_at is not null and revoked_at < now() - interval '1 day'));

  insert into public.business_device_sessions(
    business_id, user_id, device_id, token_hash, expires_at
  )
  values (
    p_business_id,
    auth.uid(),
    p_device_id,
    encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
    v_expires_at
  );

  update public.business_device_activations
  set last_seen_at = now()
  where id = v_activation.id;

  return jsonb_build_object(
    'success', true,
    'legacy', false,
    'session_token', v_token,
    'expires_at', v_expires_at
  );
end;
$function$;

revoke all on function public.create_business_device_session(uuid,uuid) from public, anon;
grant execute on function public.create_business_device_session(uuid,uuid) to authenticated;

create or replace function public.validate_business_device_session(
  p_business_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscription public.business_subscriptions%rowtype;
  v_headers jsonb;
  v_client_info text;
  v_token text;
  v_token_hash text;
begin
  if auth.uid() is null or p_business_id is null
     or not public.is_business_member(p_business_id) then
    return false;
  end if;

  select * into v_subscription
  from public.business_subscriptions
  where business_id = p_business_id;

  if not found then
    -- Grandfathered businesses retain their existing no-device-session path.
    return true;
  end if;

  if not (
    (v_subscription.status = 'trialing' and v_subscription.trial_ends_at > now())
    or
    (v_subscription.status = 'active' and v_subscription.current_period_ends_at > now())
  ) then
    return false;
  end if;

  begin
    v_headers := coalesce(
      nullif(current_setting('request.headers', true), '')::jsonb,
      '{}'::jsonb
    );
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_client_info := coalesce(v_headers ->> 'x-client-info', '');
  v_token := nullif(split_part(v_client_info, ';device-session=', 2), '');
  if v_token is null or length(v_token) <> 64 then
    return false;
  end if;

  v_token_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');
  return exists (
    select 1
    from public.business_device_sessions ds
    join public.business_device_activations da
      on da.business_id = ds.business_id
     and da.device_id = ds.device_id
    where ds.token_hash = v_token_hash
      and ds.business_id = p_business_id
      and ds.user_id = auth.uid()
      and ds.expires_at > now()
      and ds.revoked_at is null
      and da.is_active = true
  );
end;
$function$;

revoke all on function public.validate_business_device_session(uuid) from public, anon;
grant execute on function public.validate_business_device_session(uuid) to authenticated;

-- The staff-invitation Edge Function uses service_role for Auth administration and
-- membership provisioning. Revalidate the original admin's session in the same
-- database transaction as the protected membership write to close the TOCTOU gap.
create or replace function public.assign_branch_staff_membership_with_device_session(
  p_business_id uuid,
  p_branch_id uuid,
  p_user_id uuid,
  p_role text,
  p_permissions jsonb,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_subscription public.business_subscriptions%rowtype;
  v_headers jsonb;
  v_client_info text;
  v_token text;
  v_token_hash text;
  v_device_id uuid;
  v_activation_id uuid;
  v_session_id uuid;
  v_admin_membership_id uuid;
  v_group_admin_membership_id uuid;
  v_result jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required for staff membership provisioning';
  end if;
  if p_business_id is null or p_branch_id is null or p_user_id is null or p_actor_user_id is null then
    raise exception 'Business, branch, staff user and acting admin are required';
  end if;

  select bm.id into v_admin_membership_id
  from public.business_members bm
  where bm.business_id = p_business_id
    and bm.user_id = p_actor_user_id
    and bm.role = 'admin'
  for share;

  if v_admin_membership_id is null then
    select gm.id into v_group_admin_membership_id
    from public.businesses b
    join public.business_group_members gm on gm.group_id = b.group_id
    where b.id = p_business_id
      and gm.user_id = p_actor_user_id
      and gm.role in ('owner', 'admin')
    for share of gm;
  end if;

  if v_admin_membership_id is null and v_group_admin_membership_id is null then
    raise exception 'Only a business owner/admin can provision branch staff';
  end if;

  select * into v_subscription
  from public.business_subscriptions
  where business_id = p_business_id;

  if not found then
    -- Grandfathered businesses retain the pre-device-session provisioning path.
    v_result := public.assign_branch_staff_membership(
      p_business_id, p_branch_id, p_user_id, p_role, p_permissions
    );
    return v_result;
  end if;

  if not (
    (v_subscription.status = 'trialing' and v_subscription.trial_ends_at > now())
    or
    (v_subscription.status = 'active' and v_subscription.current_period_ends_at > now())
  ) then
    raise exception 'Business subscription is not active. Renew the plan to continue.';
  end if;

  begin
    v_headers := coalesce(
      nullif(current_setting('request.headers', true), '')::jsonb,
      '{}'::jsonb
    );
  exception when others then
    v_headers := '{}'::jsonb;
  end;
  v_client_info := coalesce(v_headers ->> 'x-client-info', '');
  v_token := nullif(split_part(v_client_info, ';device-session=', 2), '');
  if v_token is null or length(v_token) <> 64 then
    raise exception 'Active device session required for staff provisioning.';
  end if;
  v_token_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');

  -- Discover the installation, then lock activation before session in the same
  -- order used by deactivation, preventing a concurrent revoke/write race.
  select ds.device_id into v_device_id
  from public.business_device_sessions ds
  where ds.token_hash = v_token_hash
    and ds.business_id = p_business_id
    and ds.user_id = p_actor_user_id
    and ds.expires_at > now()
    and ds.revoked_at is null;
  if not found then
    raise exception 'Device session is invalid, expired or revoked.';
  end if;

  select da.id into v_activation_id
  from public.business_device_activations da
  where da.business_id = p_business_id
    and da.device_id = v_device_id
    and da.is_active = true
  for update;
  if not found then
    raise exception 'Device session is invalid, expired or revoked.';
  end if;

  select ds.id into v_session_id
  from public.business_device_sessions ds
  where ds.token_hash = v_token_hash
    and ds.business_id = p_business_id
    and ds.user_id = p_actor_user_id
    and ds.device_id = v_device_id
    and ds.expires_at > now()
    and ds.revoked_at is null
  for update;
  if not found then
    raise exception 'Device session is invalid, expired or revoked.';
  end if;

  v_result := public.assign_branch_staff_membership(
    p_business_id, p_branch_id, p_user_id, p_role, p_permissions
  );
  return v_result;
end;
$function$;

revoke all on function public.assign_branch_staff_membership_with_device_session(uuid,uuid,uuid,text,jsonb,uuid)
  from public, anon, authenticated;
grant execute on function public.assign_branch_staff_membership_with_device_session(uuid,uuid,uuid,text,jsonb,uuid)
  to service_role;

create or replace function public.revoke_business_device_session(
  p_business_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_headers jsonb;
  v_client_info text;
  v_token text;
  v_token_hash text;
  v_device_id uuid;
  v_revoked integer;
begin
  if auth.uid() is null or p_business_id is null then
    raise exception 'Authenticated business session required';
  end if;

  begin
    v_headers := coalesce(
      nullif(current_setting('request.headers', true), '')::jsonb,
      '{}'::jsonb
    );
  exception when others then
    v_headers := '{}'::jsonb;
  end;
  v_client_info := coalesce(v_headers ->> 'x-client-info', '');
  v_token := nullif(split_part(v_client_info, ';device-session=', 2), '');
  if v_token is null or length(v_token) <> 64 then
    return jsonb_build_object('success', true, 'revoked', false);
  end if;
  v_token_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');

  select ds.device_id into v_device_id
  from public.business_device_sessions ds
  where ds.token_hash = v_token_hash
    and ds.business_id = p_business_id
    and ds.user_id = auth.uid();

  if not found then
    return jsonb_build_object('success', true, 'revoked', false);
  end if;

  update public.business_device_sessions
  set revoked_at = coalesce(revoked_at, now())
  where business_id = p_business_id
    and user_id = auth.uid()
    and device_id = v_device_id
    and revoked_at is null;
  get diagnostics v_revoked = row_count;

  return jsonb_build_object('success', true, 'revoked', v_revoked > 0);
end;
$function$;

revoke all on function public.revoke_business_device_session(uuid) from public, anon;
grant execute on function public.revoke_business_device_session(uuid) to authenticated;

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
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_device_id is null then
    raise exception 'Business and device identifiers are required';
  end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business owner/admin can deactivate a device';
  end if;

  update public.business_device_activations
  set is_active = false, last_seen_at = now()
  where business_id = p_business_id
    and device_id = p_device_id
    and is_active = true;
  get diagnostics v_changed = row_count;

  update public.business_device_sessions
  set revoked_at = coalesce(revoked_at, now())
  where business_id = p_business_id
    and device_id = p_device_id
    and revoked_at is null;

  return jsonb_build_object('success', true, 'deactivated', v_changed > 0);
end;
$function$;

revoke all on function public.deactivate_business_device(uuid,uuid) from public, anon;
grant execute on function public.deactivate_business_device(uuid,uuid) to authenticated;

create or replace function public.enforce_active_business_device_session_for_write()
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
  v_headers jsonb;
  v_client_info text;
  v_token text;
  v_token_hash text;
  v_jwt_role text;
  v_device_id uuid;
  v_activation_id uuid;
  v_session_id uuid;
begin
  -- Trusted server-side jobs may use the service role. User-facing Edge Functions
  -- that write operational data must authorize the original user and pass a session.
  v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  if v_jwt_role = 'service_role' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if auth.uid() is null then
    if v_jwt_role in ('anon', 'authenticated')
       and nullif(current_setting('request.path', true), '') is not null then
      raise exception 'Authentication required for business writes.'
        using errcode = 'P0001';
    end if;
    -- Auth-user provisioning triggers and trusted SQL migrations run without a
    -- PostgREST request path, even when the Auth API originated from an anon client.
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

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

  select s.status, s.trial_ends_at, s.current_period_ends_at
    into v_status, v_trial_ends_at, v_current_period_ends_at
  from public.business_subscriptions s
  where s.business_id = v_business_id;

  if not found then
    -- Preserve grandfathered businesses that predate subscription/device licensing.
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if not public.is_business_member(v_business_id) then
    raise exception 'Business membership required for this operation.'
      using errcode = 'P0001';
  end if;

  if not (
    (v_status = 'trialing' and v_trial_ends_at > now())
    or
    (v_status = 'active' and v_current_period_ends_at > now())
  ) then
    raise exception 'Business subscription is not active. Renew the plan to continue.'
      using errcode = 'P0001';
  end if;

  begin
    v_headers := coalesce(
      nullif(current_setting('request.headers', true), '')::jsonb,
      '{}'::jsonb
    );
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_client_info := coalesce(v_headers ->> 'x-client-info', '');
  v_token := nullif(split_part(v_client_info, ';device-session=', 2), '');

  if v_token is null or length(v_token) <> 64 then
    raise exception 'Active device session required for this business write.'
      using errcode = 'P0001';
  end if;

  v_token_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');

  -- Lock activation first, then session, matching the deactivation/revocation
  -- lock order. Concurrent revocation therefore serializes with this write.
  select ds.device_id into v_device_id
  from public.business_device_sessions ds
  where ds.token_hash = v_token_hash
    and ds.business_id = v_business_id
    and ds.user_id = auth.uid()
    and ds.expires_at > now()
    and ds.revoked_at is null;
  if not found then
    raise exception 'Device session is invalid, expired or revoked.'
      using errcode = 'P0001';
  end if;

  select da.id into v_activation_id
  from public.business_device_activations da
  where da.business_id = v_business_id
    and da.device_id = v_device_id
    and da.is_active = true
  for share;
  if not found then
    raise exception 'Device session is invalid, expired or revoked.'
      using errcode = 'P0001';
  end if;

  select ds.id into v_session_id
  from public.business_device_sessions ds
  where ds.token_hash = v_token_hash
    and ds.business_id = v_business_id
    and ds.user_id = auth.uid()
    and ds.device_id = v_device_id
    and ds.expires_at > now()
    and ds.revoked_at is null
  for share;
  if not found then
    raise exception 'Device session is invalid, expired or revoked.'
      using errcode = 'P0001';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

revoke all on function public.enforce_active_business_device_session_for_write()
  from public, anon, authenticated;

do $attach_device_session_guards$
declare
  v_table text;
  v_tables text[] := array[
    'branch_memberships',
    'branches',
    'businesses',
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
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format(
        'drop trigger if exists enforce_active_business_device_session on public.%I',
        v_table
      );
      execute format(
        'create trigger enforce_active_business_device_session
         before insert or update or delete on public.%I
         for each row execute function public.enforce_active_business_device_session_for_write()',
        v_table
      );
    end if;
  end loop;
end;
$attach_device_session_guards$;

comment on table public.business_device_sessions is
  'Short-lived hashed device-session tokens. Deactivation revokes sessions; token values are returned only once to the authenticated client.';

comment on function public.enforce_active_business_device_session_for_write() is
  'Requires a valid, unexpired, non-revoked server-issued device session for authenticated writes to subscription-enabled business records. Legacy businesses and trusted service-role jobs retain their existing path.';
