-- Al Syed Business Suite: guarded offline POS reconciliation RPC.
-- Candidate migration; do not apply to production until separately approved.

create or replace function public.commit_offline_pos_sale(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_branch_id uuid;
  v_saved_payload jsonb;
  v_existing jsonb;
  v_item jsonb;
  v_product_id uuid;
  v_expected_price numeric;
  v_current_price numeric(14,2);
  v_tax_enabled boolean := false;
  v_tax_rate numeric(7,4) := 0;
  v_tax_label text := 'Tax';
  v_tax_mode text := 'exclusive';
  v_expected_tax_enabled boolean;
  v_expected_tax_rate numeric(7,4);
  v_expected_tax_label text;
  v_expected_tax_mode text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_idempotency_key is null
     or coalesce(jsonb_typeof(p_payload), '') <> 'object' then
    raise exception 'Invalid offline transaction request';
  end if;

  v_branch_id := nullif(p_payload->>'branch_id', '')::uuid;
  if v_branch_id is null
     or not public.has_branch_module_access(
       p_business_id, v_branch_id, 'sales', 'create', 'create'
     ) then
    raise exception 'Sales create permission required';
  end if;

  if coalesce(jsonb_typeof(p_payload->'items'), '') <> 'array'
     or jsonb_array_length(p_payload->'items') < 1
     or jsonb_array_length(p_payload->'items') > 500 then
    raise exception 'Offline sale must contain between 1 and 500 items';
  end if;

  if nullif(pg_catalog.btrim(coalesce(p_payload->>'voucher_code', '')), '') is not null then
    raise exception 'Offline checkout does not support voucher redemption; reconnect and retry online';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_payload->'items') as x(item)
    where coalesce(jsonb_typeof(x.item), '') <> 'object'
       or coalesce(jsonb_typeof(x.item->'product_id'), '') <> 'string'
       or nullif(x.item->>'product_id', '') is null
       or coalesce(jsonb_typeof(x.item->'expected_unit_price'), '') <> 'number'
  ) then
    raise exception 'Every offline sale item must include a product ID and expected unit price';
  end if;

  -- Completed requests are authoritative even if the price changed later.
  select r.request_payload, r.result
    into v_saved_payload, v_existing
  from public.business_transaction_requests r
  where r.business_id = p_business_id
    and r.operation = 'pos_sale'
    and r.idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_saved_payload is distinct from p_payload then
      raise exception 'Idempotency key was already used for a different request';
    end if;
    if v_existing is not null then
      return public.commit_pos_sale(p_business_id, p_idempotency_key, p_payload);
    end if;
    raise exception 'Matching offline transaction is still being processed';
  end if;

  -- The online atomic POS RPC reads the current business tax settings.
  -- Offline replay must prove that the settings used for the local quote still
  -- match; otherwise the server could silently charge a different total.
  if coalesce(jsonb_typeof(p_payload->'expected_tax_settings'), '') <> 'object'
     or coalesce(jsonb_typeof(p_payload->'expected_tax_settings'->'enabled'), '') <> 'boolean'
     or coalesce(jsonb_typeof(p_payload->'expected_tax_settings'->'rate'), '') <> 'number'
     or coalesce(jsonb_typeof(p_payload->'expected_tax_settings'->'label'), '') <> 'string'
     or coalesce(jsonb_typeof(p_payload->'expected_tax_settings'->'mode'), '') <> 'string' then
    raise exception 'Offline sale must include the tax settings used for its quote';
  end if;

  v_expected_tax_enabled := (p_payload->'expected_tax_settings'->>'enabled')::boolean;
  v_expected_tax_rate := (p_payload->'expected_tax_settings'->>'rate')::numeric;
  v_expected_tax_label := p_payload->'expected_tax_settings'->>'label';
  v_expected_tax_mode := p_payload->'expected_tax_settings'->>'mode';

  if v_expected_tax_rate < 0 or v_expected_tax_rate > 100
     or v_expected_tax_label is null or pg_catalog.length(v_expected_tax_label) > 40
     or v_expected_tax_mode not in ('inclusive','exclusive') then
    raise exception 'Offline tax quote settings are invalid';
  end if;

  select coalesce(bs.pos_tax_enabled, false),
         coalesce(bs.pos_tax_rate, 0),
         coalesce(bs.pos_tax_label, 'Tax'),
         coalesce(bs.pos_tax_mode, 'exclusive')
    into v_tax_enabled, v_tax_rate, v_tax_label, v_tax_mode
  from public.business_settings bs
  where bs.business_id = p_business_id
  for update;

  if not found then
    v_tax_enabled := false;
    v_tax_rate := 0;
    v_tax_label := 'Tax';
    v_tax_mode := 'exclusive';
  end if;

  if v_expected_tax_enabled is distinct from v_tax_enabled
     or round(v_expected_tax_rate, 4) is distinct from round(v_tax_rate, 4)
     or v_expected_tax_label is distinct from v_tax_label
     or v_expected_tax_mode is distinct from v_tax_mode then
    raise exception 'Offline tax settings changed; reconnect and review the sale';
  end if;

  -- Lock distinct products in deterministic order; the locks remain held
  -- when the existing atomic RPC is called.
  for v_product_id in
    select distinct (x.item->>'product_id')::uuid
    from pg_catalog.jsonb_array_elements(p_payload->'items') as x(item)
    order by 1
  loop
    select p.sale_price
      into v_current_price
    from public.products p
    where p.id = v_product_id
      and p.business_id = p_business_id
      and p.branch_id = v_branch_id
      and p.is_active = true
    for update;

    if not found then
      raise exception 'Product not found in selected branch';
    end if;
  end loop;

  -- A concurrent same-key request may have completed while locks were waited on.
  select r.request_payload, r.result
    into v_saved_payload, v_existing
  from public.business_transaction_requests r
  where r.business_id = p_business_id
    and r.operation = 'pos_sale'
    and r.idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_saved_payload is distinct from p_payload then
      raise exception 'Idempotency key was already used for a different request';
    end if;
    if v_existing is not null then
      return public.commit_pos_sale(p_business_id, p_idempotency_key, p_payload);
    end if;
    raise exception 'Matching offline transaction is still being processed';
  end if;

  for v_item in
    select value from pg_catalog.jsonb_array_elements(p_payload->'items')
  loop
    v_expected_price := (v_item->>'expected_unit_price')::numeric;
    if v_expected_price < 0
       or v_expected_price > 999999999999
       or v_expected_price <> round(v_expected_price, 2) then
      raise exception 'Offline expected unit price is invalid';
    end if;

    select p.sale_price
      into v_current_price
    from public.products p
    where p.id = (v_item->>'product_id')::uuid
      and p.business_id = p_business_id
      and p.branch_id = v_branch_id
      and p.is_active = true;

    if not found then
      raise exception 'Product not found in selected branch';
    end if;

    if v_expected_price <> v_current_price then
      raise exception 'Offline price changed for product %; refresh catalogue and retry online',
        v_item->>'product_id';
    end if;
  end loop;

  -- Preserve the exact request payload; the existing RPC remains authoritative
  -- for totals, stock, discount permissions, payments, ledger and idempotency.
  return public.commit_pos_sale(p_business_id, p_idempotency_key, p_payload);
end;
$function$;

revoke all on function public.commit_offline_pos_sale(uuid, uuid, jsonb)
  from public, anon;
grant execute on function public.commit_offline_pos_sale(uuid, uuid, jsonb)
  to authenticated;

comment on function public.commit_offline_pos_sale(uuid, uuid, jsonb) is
  'Offline POS replay guard: compare cached expected prices under product locks, then delegate unchanged payload to the atomic POS transaction.';
