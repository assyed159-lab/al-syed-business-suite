-- Persist entered customer phone/address with the cloud invoice, including walk-in sales.
alter table public.sales
  add column if not exists customer_phone text,
  add column if not exists customer_address text;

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
  v_customer_phone text;
  v_customer_address text;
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
  v_customer_phone := nullif(pg_catalog.btrim(coalesce(p_payload->>'customer_phone', '')), '');
  v_customer_address := nullif(pg_catalog.btrim(coalesce(p_payload->>'customer_address', '')), '');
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
    loyalty_points_earned, payment_method, customer_phone, customer_address
  ) values (
    p_business_id, v_branch_id, v_customer_id, v_invoice_number,
    coalesce(v_customer_name, (select c.name from public.customers c where c.id = v_customer_id and c.business_id = p_business_id)),
    v_subtotal, v_discount, v_total, v_applied, v_remaining, v_change,
    v_cost, v_profit, nullif(p_payload->>'notes', ''), v_manual_discount,
    v_voucher_discount, v_voucher_code, v_loyalty_points, v_payment_method,
    v_customer_phone, v_customer_address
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


