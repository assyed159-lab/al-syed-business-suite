-- Cloud POS extension: server-managed vouchers, loyalty and invoice metadata.
-- Checkout validates and redeems vouchers, awards loyalty points, writes invoice
-- history, payments and stock in the same PostgreSQL transaction.

alter table public.sales
  add column if not exists manual_discount numeric(14,2) not null default 0,
  add column if not exists voucher_discount numeric(14,2) not null default 0,
  add column if not exists voucher_code text,
  add column if not exists loyalty_points_earned integer not null default 0,
  add column if not exists payment_method text not null default 'cash';

alter table public.customers
  add column if not exists loyalty_points integer not null default 0;

create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  code text not null,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value numeric(14,2) not null check (discount_value > 0),
  min_purchase numeric(14,2) not null default 0 check (min_purchase >= 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  expires_on date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, branch_id, code),
  check (discount_type <> 'percent' or discount_value <= 100)
);

create table if not exists public.voucher_redemptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  voucher_id uuid not null references public.vouchers(id),
  sale_id uuid not null references public.sales(id) on delete cascade,
  customer_id uuid references public.customers(id),
  code text not null,
  discount_amount numeric(14,2) not null check (discount_amount > 0),
  redeemed_by uuid not null default auth.uid(),
  redeemed_at timestamptz not null default now(),
  unique (voucher_id, sale_id)
);

create index if not exists vouchers_branch_active_idx
  on public.vouchers (business_id, branch_id, is_active, code);
create index if not exists voucher_redemptions_branch_date_idx
  on public.voucher_redemptions (business_id, branch_id, redeemed_at desc);
create index if not exists sales_branch_date_idx
  on public.sales (business_id, branch_id, sale_date desc);

alter table public.vouchers enable row level security;
alter table public.voucher_redemptions enable row level security;

drop policy if exists "Branch members can view vouchers" on public.vouchers;
create policy "Branch members can view vouchers"
  on public.vouchers for select to authenticated
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Business admins can manage vouchers" on public.vouchers;
create policy "Business admins can manage vouchers"
  on public.vouchers for all to authenticated
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

drop policy if exists "Branch members can view voucher redemptions" on public.voucher_redemptions;
create policy "Branch members can view voucher redemptions"
  on public.voucher_redemptions for select to authenticated
  using (public.has_branch_access(business_id, branch_id, 'view'));

grant select, insert, update, delete on public.vouchers to authenticated;
grant select on public.voucher_redemptions to authenticated;

-- Al Syed Business Suite: atomic POS sale and purchase RPCs.
-- Apply only after migrations 202612180001-202612190006.
-- All totals, stock changes, payment events, cash ledger rows, and idempotency
-- completion are committed or rolled back together by PostgreSQL.

create or replace function public.commit_pos_sale(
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
  v_customer_id uuid;
  v_customer_name text;
  v_invoice_number text;
  v_payment_method text;
  v_subtotal numeric(14,2) := 0;
  v_discount numeric(14,2) := 0;
  v_total numeric(14,2) := 0;
  v_received numeric(14,2) := 0;
  v_applied numeric(14,2) := 0;
  v_change numeric(14,2) := 0;
  v_remaining numeric(14,2) := 0;
  v_cost numeric(14,2) := 0;
  v_profit numeric(14,2) := 0;
  v_sale_id uuid;
  v_existing jsonb;
  v_saved_payload jsonb;
  v_item jsonb;
  v_product record;
  v_qty numeric(14,3);
  v_line_gross numeric(14,2);
  v_line_discount numeric(14,2);
  v_line_total numeric(14,2);
  v_line_cost numeric(14,2);
  v_line_profit numeric(14,2);
  v_item_count integer := 0;
  v_payment_method_input text;
  v_manual_discount numeric(14,2) := 0;
  v_voucher_discount numeric(14,2) := 0;
  v_voucher_code text;
  v_voucher record;
  v_loyalty_points integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_idempotency_key is null
     or coalesce(jsonb_typeof(p_payload), '') <> 'object' then
    raise exception 'Invalid transaction request';
  end if;

  v_branch_id := nullif(p_payload->>'branch_id', '')::uuid;
  if v_branch_id is null
     or not public.has_branch_access(p_business_id, v_branch_id, 'create') then
    raise exception 'Branch create permission required';
  end if;

  if coalesce(jsonb_typeof(p_payload->'items'), '') <> 'array'
     or jsonb_array_length(p_payload->'items') < 1
     or jsonb_array_length(p_payload->'items') > 500 then
    raise exception 'Sale must contain between 1 and 500 items';
  end if;

  v_customer_id := nullif(p_payload->>'customer_id', '')::uuid;
  v_customer_name := nullif(pg_catalog.btrim(coalesce(p_payload->>'customer_name', '')), '');
  v_invoice_number := nullif(pg_catalog.btrim(coalesce(p_payload->>'invoice_number', '')), '');
  if v_invoice_number is null then
    v_invoice_number := 'INV-' || pg_catalog.replace(p_idempotency_key::text, '-', '');
  end if;
  if pg_catalog.length(v_invoice_number) > 100 then
    raise exception 'Invoice number is too long';
  end if;

  v_manual_discount := coalesce(nullif(p_payload->>'manual_discount', '')::numeric, nullif(p_payload->>'discount', '')::numeric, 0);
  v_discount := v_manual_discount;
  v_voucher_code := nullif(upper(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_payload->>'voucher_code', '')), '[[:space:]]+', '', 'g')), '');
  v_received := coalesce(nullif(p_payload->>'received', '')::numeric, 0);
  if v_discount < 0 or v_received < 0 or v_discount > 999999999999
     or v_received > 999999999999 then
    raise exception 'Invalid discount or received amount';
  end if;

  v_payment_method_input := lower(pg_catalog.btrim(coalesce(p_payload->>'payment_method', 'cash')));
  v_payment_method := case v_payment_method_input
    when 'cash' then 'cash'
    when 'jazzcash' then 'jazzcash'
    when 'easypaisa' then 'easypaisa'
    when 'bank' then 'bank'
    when 'card' then 'card'
    else 'other'
  end;

  insert into public.business_transaction_requests
    (business_id, operation, idempotency_key, request_payload, created_by)
  values
    (p_business_id, 'pos_sale', p_idempotency_key, p_payload, v_user_id)
  on conflict (business_id, operation, idempotency_key) do nothing;

  if not found then
    select r.result, r.request_payload
      into v_existing, v_saved_payload
    from public.business_transaction_requests r
    where r.business_id = p_business_id
      and r.operation = 'pos_sale'
      and r.idempotency_key = p_idempotency_key
    for update;
    if v_saved_payload is distinct from p_payload then
      raise exception 'Idempotency key was already used for a different request';
    end if;
    if v_existing is not null then
      return v_existing;
    end if;
    raise exception 'Matching transaction is still being processed';
  end if;

  if v_customer_id is not null and not exists (
    select 1 from public.customers c
    where c.id = v_customer_id and c.business_id = p_business_id
      and (c.branch_id = v_branch_id or c.branch_id is null)
  ) then
    raise exception 'Customer does not belong to this business and branch';
  end if;

  -- Lock and validate every product before any stock is changed.
  for v_item in select value from jsonb_array_elements(p_payload->'items')
  loop
    v_item_count := v_item_count + 1;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 999999 then
      raise exception 'Invalid sale quantity';
    end if;
    select p.id, p.name, p.code, p.sale_price, p.purchase_price, p.quantity
      into v_product
    from public.products p
    where p.id = (v_item->>'product_id')::uuid
      and p.business_id = p_business_id
      and p.branch_id = v_branch_id
      and p.is_active = true
    for update;
    if not found then
      raise exception 'Product not found in selected branch';
    end if;
    if v_product.quantity < v_qty then
      raise exception 'Insufficient stock for product %', v_product.name;
    end if;
    v_subtotal := v_subtotal + round(v_product.sale_price * v_qty, 2);
    v_cost := v_cost + round(v_product.purchase_price * v_qty, 2);
  end loop;

  v_subtotal := round(v_subtotal, 2);
  if v_manual_discount > v_subtotal then
    raise exception 'Discount cannot exceed subtotal';
  end if;

  if v_voucher_code is not null then
    select v.* into v_voucher
    from public.vouchers v
    where v.business_id = p_business_id
      and v.branch_id = v_branch_id
      and upper(v.code) = v_voucher_code
    for update;
    if not found then raise exception 'Voucher code not found'; end if;
    if not v_voucher.is_active then raise exception 'Voucher is inactive'; end if;
    if v_voucher.expires_on is not null and v_voucher.expires_on < current_date then
      raise exception 'Voucher has expired';
    end if;
    if v_voucher.max_uses is not null and v_voucher.used_count >= v_voucher.max_uses then
      raise exception 'Voucher usage limit reached';
    end if;
    if v_subtotal - v_manual_discount < v_voucher.min_purchase then
      raise exception 'Voucher minimum purchase not met';
    end if;
    v_voucher_discount := least(
      v_subtotal - v_manual_discount,
      case when v_voucher.discount_type = 'percent'
        then round((v_subtotal - v_manual_discount) * v_voucher.discount_value / 100, 2)
        else v_voucher.discount_value end
    );
    if v_voucher_discount <= 0 then raise exception 'Voucher discount is invalid'; end if;
  end if;

  v_discount := round(v_manual_discount + v_voucher_discount, 2);
  v_total := round(v_subtotal - v_discount, 2);
  v_loyalty_points := case when v_customer_id is null then 0 else floor(v_total / 100)::integer end;
  v_applied := least(v_received, v_total);
  v_change := greatest(v_received - v_total, 0);
  v_remaining := greatest(v_total - v_applied, 0);
  v_profit := round(v_total - v_cost, 2);

  insert into public.sales (
    business_id, branch_id, customer_id, invoice_number, customer_name,
    subtotal, discount, total, received, remaining, change_amount,
    cost, profit, notes, manual_discount, voucher_discount, voucher_code,
    loyalty_points_earned, payment_method
  ) values (
    p_business_id, v_branch_id, v_customer_id, v_invoice_number,
    coalesce(v_customer_name, (select c.name from public.customers c where c.id = v_customer_id and c.business_id = p_business_id)),
    v_subtotal, v_discount, v_total, v_applied, v_remaining, v_change,
    v_cost, v_profit, nullif(p_payload->>'notes', ''), v_manual_discount,
    v_voucher_discount, v_voucher_code, v_loyalty_points, v_payment_method
  ) returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_payload->'items')
  loop
    v_qty := (v_item->>'quantity')::numeric;
    select p.id, p.name, p.code, p.sale_price, p.purchase_price
      into v_product
    from public.products p
    where p.id = (v_item->>'product_id')::uuid
      and p.business_id = p_business_id and p.branch_id = v_branch_id
    for update;

    v_line_gross := round(v_product.sale_price * v_qty, 2);
    v_line_discount := case
      when v_subtotal = 0 then 0
      else round(v_discount * v_line_gross / v_subtotal, 2)
    end;
    v_line_total := greatest(0, v_line_gross - v_line_discount);
    v_line_cost := round(v_product.purchase_price * v_qty, 2);
    v_line_profit := round(v_line_total - v_line_cost, 2);

    insert into public.sale_items (
      business_id, sale_id, product_id, product_name, product_code,
      quantity, unit_price, purchase_price, discount, line_total,
      line_cost, line_profit
    ) values (
      p_business_id, v_sale_id, v_product.id, v_product.name, v_product.code,
      v_qty, v_product.sale_price, v_product.purchase_price,
      v_line_discount, v_line_total, v_line_cost, v_line_profit
    );

    update public.products
      set quantity = quantity - v_qty, updated_at = now()
    where id = v_product.id and business_id = p_business_id;
  end loop;

  if v_voucher_code is not null then
    update public.vouchers
      set used_count = used_count + 1, updated_at = now()
    where id = v_voucher.id and business_id = p_business_id;
    insert into public.voucher_redemptions (
      business_id, branch_id, voucher_id, sale_id, customer_id, code, discount_amount, redeemed_by
    ) values (
      p_business_id, v_branch_id, v_voucher.id, v_sale_id, v_customer_id,
      v_voucher_code, v_voucher_discount, v_user_id
    );
  end if;

  if v_customer_id is not null and v_loyalty_points > 0 then
    update public.customers
      set loyalty_points = coalesce(loyalty_points, 0) + v_loyalty_points
    where id = v_customer_id and business_id = p_business_id;
  end if;

  if v_applied > 0 then
    insert into public.sale_payments (
      business_id, sale_id, entry_type, amount, payment_method,
      idempotency_key, received_by
    ) values (
      p_business_id, v_sale_id, 'receipt', v_applied, v_payment_method,
      p_idempotency_key, v_user_id
    );

    insert into public.cash_ledger_entries (
      business_id, branch_id, entry_type, direction, amount,
      payment_method, source_table, source_id, idempotency_key,
      created_by, reference, party_label, metadata
    ) values (
      p_business_id, v_branch_id, 'sale_receipt', 'in', v_applied,
      v_payment_method, 'sales', v_sale_id, gen_random_uuid(),
      v_user_id, v_invoice_number, v_customer_name,
      jsonb_build_object('sale_id', v_sale_id, 'change_amount', v_change)
    );
  end if;

  v_existing := jsonb_build_object(
    'success', true,
    'operation', 'pos_sale',
    'sale_id', v_sale_id,
    'invoice_number', v_invoice_number,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'total', v_total,
    'received', v_applied,
    'remaining', v_remaining,
    'change_amount', v_change,
    'cost', v_cost,
    'profit', v_profit,
    'manual_discount', v_manual_discount,
    'voucher_discount', v_voucher_discount,
    'voucher_code', v_voucher_code,
    'loyalty_points_earned', v_loyalty_points
  );

  update public.business_transaction_requests
    set result = v_existing, completed_at = now()
  where business_id = p_business_id and operation = 'pos_sale'
    and idempotency_key = p_idempotency_key;

  return v_existing;
end;
$function$;

create or replace function public.commit_purchase(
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
  v_supplier_id uuid;
  v_supplier_name text;
  v_supplier_phone text;
  v_supplier_address text;
  v_invoice_number text;
  v_purchase_date date;
  v_payment_method text;
  v_total numeric(14,2) := 0;
  v_paid numeric(14,2) := 0;
  v_remaining numeric(14,2) := 0;
  v_purchase_id uuid;
  v_payment_event_id uuid;
  v_existing jsonb;
  v_saved_payload jsonb;
  v_item jsonb;
  v_product record;
  v_qty numeric(14,3);
  v_price numeric(14,2);
  v_line_total numeric(14,2);
  v_item_count integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_idempotency_key is null
     or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid transaction request';
  end if;

  v_branch_id := nullif(p_payload->>'branch_id', '')::uuid;
  if v_branch_id is null
     or not public.has_branch_access(p_business_id, v_branch_id, 'create') then
    raise exception 'Branch create permission required';
  end if;
  if jsonb_typeof(p_payload->'items') <> 'array'
     or jsonb_array_length(p_payload->'items') < 1
     or jsonb_array_length(p_payload->'items') > 500 then
    raise exception 'Purchase must contain between 1 and 500 items';
  end if;

  v_supplier_id := nullif(p_payload->>'supplier_id', '')::uuid;
  v_supplier_name := nullif(pg_catalog.btrim(coalesce(p_payload->>'supplier_name', '')), '');
  v_supplier_phone := nullif(pg_catalog.btrim(coalesce(p_payload->>'supplier_phone', '')), '');
  v_supplier_address := nullif(pg_catalog.btrim(coalesce(p_payload->>'supplier_address', '')), '');
  if v_supplier_id is null and v_supplier_name is null then
    raise exception 'Supplier name is required';
  end if;
  if v_supplier_name is null and v_supplier_id is not null then
    select s.name, s.phone, s.address into v_supplier_name, v_supplier_phone, v_supplier_address
    from public.suppliers s
    where s.id = v_supplier_id and s.business_id = p_business_id
      and s.branch_id = v_branch_id;
    if not found then raise exception 'Supplier not found in selected branch'; end if;
  end if;
  if v_supplier_id is not null and not exists (
    select 1 from public.suppliers s
    where s.id = v_supplier_id and s.business_id = p_business_id
      and s.branch_id = v_branch_id
  ) then raise exception 'Supplier does not belong to selected branch'; end if;

  v_invoice_number := nullif(pg_catalog.btrim(coalesce(p_payload->>'invoice_number', '')), '');
  v_purchase_date := coalesce(nullif(p_payload->>'purchase_date', '')::date, current_date);
  v_paid := coalesce(nullif(p_payload->>'paid', '')::numeric, 0);
  if v_paid < 0 or v_paid > 999999999999 then
    raise exception 'Invalid paid amount';
  end if;
  v_payment_method := case lower(pg_catalog.btrim(coalesce(p_payload->>'payment_method', 'cash')))
    when 'cash' then 'cash'
    when 'jazzcash' then 'jazzcash'
    when 'easypaisa' then 'easypaisa'
    when 'bank' then 'bank'
    when 'card' then 'card'
    else 'other'
  end;

  insert into public.business_transaction_requests
    (business_id, operation, idempotency_key, request_payload, created_by)
  values (p_business_id, 'purchase', p_idempotency_key, p_payload, v_user_id)
  on conflict (business_id, operation, idempotency_key) do nothing;

  if not found then
    select r.result, r.request_payload into v_existing, v_saved_payload
    from public.business_transaction_requests r
    where r.business_id = p_business_id and r.operation = 'purchase'
      and r.idempotency_key = p_idempotency_key
    for update;
    if v_saved_payload is distinct from p_payload then
      raise exception 'Idempotency key was already used for a different request';
    end if;
    if v_existing is not null then return v_existing; end if;
    raise exception 'Matching transaction is still being processed';
  end if;

  if v_supplier_id is null then
    insert into public.suppliers (
      business_id, branch_id, name, phone, address
    ) values (
      p_business_id, v_branch_id, v_supplier_name, v_supplier_phone, v_supplier_address
    ) returning id into v_supplier_id;
  end if;

  for v_item in select value from jsonb_array_elements(p_payload->'items')
  loop
    v_item_count := v_item_count + 1;
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'purchase_price')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 999999 or v_price is null or v_price < 0 or v_price > 999999999 then
      raise exception 'Invalid purchase quantity or price';
    end if;
    select p.id, p.name, p.code, p.quantity
      into v_product
    from public.products p
    where p.id = (v_item->>'product_id')::uuid
      and p.business_id = p_business_id
      and p.branch_id = v_branch_id
      and p.is_active = true
    for update;
    if not found then raise exception 'Product not found in selected branch'; end if;
    v_total := v_total + round(v_qty * v_price, 2);
  end loop;

  v_total := round(v_total, 2);
  if v_paid > v_total then raise exception 'Paid amount cannot exceed purchase total'; end if;
  v_remaining := greatest(v_total - v_paid, 0);

  insert into public.purchases (
    business_id, branch_id, supplier_id, supplier_name, supplier_phone,
    supplier_address, invoice_number, purchase_date, total, paid, remaining, notes
  ) values (
    p_business_id, v_branch_id, v_supplier_id, v_supplier_name, v_supplier_phone,
    v_supplier_address, v_invoice_number, v_purchase_date, v_total, v_paid,
    v_remaining, nullif(p_payload->>'notes', '')
  ) returning id into v_purchase_id;

  for v_item in select value from jsonb_array_elements(p_payload->'items')
  loop
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'purchase_price')::numeric;
    select p.id, p.name, p.code
      into v_product
    from public.products p
    where p.id = (v_item->>'product_id')::uuid
      and p.business_id = p_business_id and p.branch_id = v_branch_id
    for update;

    v_line_total := round(v_qty * v_price, 2);
    insert into public.purchase_items (
      business_id, purchase_id, product_id, product_name, product_code,
      quantity, purchase_price, line_total
    ) values (
      p_business_id, v_purchase_id, v_product.id, v_product.name,
      v_product.code, v_qty, v_price, v_line_total
    );

    update public.products
      set quantity = quantity + v_qty,
          purchase_price = v_price,
          updated_at = now()
    where id = v_product.id and business_id = p_business_id;
  end loop;

  if v_paid > 0 then
    insert into public.supplier_payment_events (
      business_id, branch_id, supplier_id, supplier_name, amount,
      payment_method, payment_date, reference, note, idempotency_key, paid_by
    ) values (
      p_business_id, v_branch_id, v_supplier_id, v_supplier_name, v_paid,
      v_payment_method, v_purchase_date, v_invoice_number,
      'Initial payment for purchase', gen_random_uuid(), v_user_id
    ) returning id into v_payment_event_id;

    insert into public.supplier_payment_allocations (
      business_id, branch_id, supplier_id, payment_event_id, purchase_id, amount
    ) values (
      p_business_id, v_branch_id, v_supplier_id, v_payment_event_id, v_purchase_id, v_paid
    );

    insert into public.cash_ledger_entries (
      business_id, branch_id, entry_type, direction, amount,
      payment_method, source_table, source_id, source_event_id,
      idempotency_key, created_by, reference, party_label, metadata
    ) values (
      p_business_id, v_branch_id, 'purchase_payment', 'out', v_paid,
      v_payment_method, 'purchases', v_purchase_id, v_payment_event_id,
      gen_random_uuid(), v_user_id, v_invoice_number, v_supplier_name,
      jsonb_build_object('purchase_id', v_purchase_id, 'payment_event_id', v_payment_event_id)
    );
  end if;

  v_existing := jsonb_build_object(
    'success', true,
    'operation', 'purchase',
    'purchase_id', v_purchase_id,
    'supplier_id', v_supplier_id,
    'total', v_total,
    'paid', v_paid,
    'remaining', v_remaining
  );

  update public.business_transaction_requests
    set result = v_existing, completed_at = now()
  where business_id = p_business_id and operation = 'purchase'
    and idempotency_key = p_idempotency_key;

  return v_existing;
end;
$function$;

revoke all on function public.commit_pos_sale(uuid, uuid, jsonb) from public, anon;
revoke all on function public.commit_purchase(uuid, uuid, jsonb) from public, anon;
grant execute on function public.commit_pos_sale(uuid, uuid, jsonb) to authenticated;
grant execute on function public.commit_purchase(uuid, uuid, jsonb) to authenticated;

comment on function public.commit_pos_sale(uuid, uuid, jsonb) is
  'Atomic POS checkout: validates branch access and stock, writes sale/items/payments/cash ledger, and completes idempotency in one transaction.';
comment on function public.commit_purchase(uuid, uuid, jsonb) is
  'Atomic purchase posting: validates branch access and products, updates stock, writes purchase/items/supplier payment allocations/cash ledger, and completes idempotency in one transaction.';
