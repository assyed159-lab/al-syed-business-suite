-- POS tax and split-tender checkout foundation.
-- Draft-only rollout: do not apply to production until return/exchange tax
-- allocation and the full disposable PostgreSQL acceptance suite are complete.

alter table public.business_settings
  add column if not exists pos_tax_enabled boolean not null default false,
  add column if not exists pos_tax_rate numeric(7,4) not null default 0
    check (pos_tax_rate >= 0 and pos_tax_rate <= 100),
  add column if not exists pos_tax_label text not null default 'Tax'
    check (char_length(pos_tax_label) <= 40),
  add column if not exists pos_tax_mode text not null default 'exclusive'
    check (pos_tax_mode in ('exclusive','inclusive'));

alter table public.sales
  add column if not exists taxable_base numeric(14,2) not null default 0,
  add column if not exists tax_amount numeric(14,2) not null default 0,
  add column if not exists tax_rate numeric(7,4) not null default 0,
  add column if not exists tax_label text not null default 'Tax',
  add column if not exists tax_mode text not null default 'exclusive'
    check (tax_mode in ('exclusive','inclusive'));

alter table public.sale_items
  add column if not exists tax_amount numeric(14,2) not null default 0,
  add column if not exists returned_tax_amount numeric(14,2) not null default 0
    check (returned_tax_amount >= 0 and returned_tax_amount <= tax_amount);

alter table public.sales_returns
  add column if not exists tax_amount numeric(14,2) not null default 0;

alter table public.sales_return_items
  add column if not exists tax_amount numeric(14,2) not null default 0;

alter table public.sales_exchanges
  add column if not exists returned_tax_amount numeric(14,2) not null default 0,
  add column if not exists replacement_tax_amount numeric(14,2) not null default 0;

alter table public.sales_exchange_items
  add column if not exists tax_amount numeric(14,2) not null default 0;

do $migration$
declare
  v_definition text;
  v_old_declarations text := '  v_loyalty_points integer := 0;';
  v_new_declarations text := $decl$
  v_loyalty_points integer := 0;
  v_tax_enabled boolean := false;
  v_tax_rate numeric(7,4) := 0;
  v_tax_label text := 'Tax';
  v_tax_mode text := 'exclusive';
  v_discounted_amount numeric(14,2) := 0;
  v_taxable_base numeric(14,2) := 0;
  v_tax_amount numeric(14,2) := 0;
  v_line_tax numeric(14,2) := 0;
  v_tax_cumulative numeric(14,2) := 0;
  v_tax_allocated numeric(14,2) := 0;
  v_payment_allocations jsonb := '[]'::jsonb;
  v_normalized_payment_allocations jsonb := '[]'::jsonb;
  v_payment_event_keys jsonb := '[]'::jsonb;
  v_payment_entry jsonb;
  v_payment_amount numeric(14,2) := 0;
  v_cash_applied numeric(14,2) := 0;
  v_cash_received numeric(14,2) := 0;
  v_payment_count integer := 0;
  v_payment_loop_index integer := 0;
  v_payment_event_key uuid;
  v_payment_event_id uuid;
  v_verified_payment_count integer := 0;
  v_verified_payment_total numeric(14,2) := 0;
  v_expected_payment_count integer := 0;
$decl$;
  v_old_totals text := $old$
  v_discount := round(v_manual_discount + v_voucher_discount, 2);
  if v_discount > 0 and not public.has_branch_module_access(p_business_id, v_branch_id, 'sales', 'discount', 'create') then
    raise exception 'Sales discount permission required';
  end if;
  v_total := round(v_subtotal - v_discount, 2);
  v_loyalty_points := case when v_customer_id is null then 0 else floor(v_total / 100)::integer end;
  v_applied := least(v_received, v_total);
  v_change := greatest(v_received - v_total, 0);
  v_remaining := greatest(v_total - v_applied, 0);
  v_profit := round(v_total - v_cost, 2);
$old$;
  v_new_totals text := $new$
  v_discount := round(v_manual_discount + v_voucher_discount, 2);
  if v_discount > 0 and not public.has_branch_module_access(p_business_id, v_branch_id, 'sales', 'discount', 'create') then
    raise exception 'Sales discount permission required';
  end if;
  v_discounted_amount := round(v_subtotal - v_discount, 2);

  select coalesce(bs.pos_tax_enabled, false),
         coalesce(bs.pos_tax_rate, 0),
         coalesce(bs.pos_tax_label, 'Tax'),
         coalesce(bs.pos_tax_mode, 'exclusive')
    into v_tax_enabled, v_tax_rate, v_tax_label, v_tax_mode
  from public.business_settings bs
  where bs.business_id = p_business_id;

  if not found then
    v_tax_enabled := false;
    v_tax_rate := 0;
    v_tax_label := 'Tax';
    v_tax_mode := 'exclusive';
  end if;

  if v_tax_rate < 0 or v_tax_rate > 100
     or v_tax_mode not in ('exclusive','inclusive')
     or pg_catalog.length(v_tax_label) > 40 then
    raise exception 'Business POS tax settings are invalid';
  end if;

  v_taxable_base := case
    when not v_tax_enabled or v_tax_rate = 0 then v_discounted_amount
    when v_tax_mode = 'inclusive' then round(v_discounted_amount / (1 + v_tax_rate / 100), 2)
    else v_discounted_amount
  end;
  v_tax_amount := case
    when not v_tax_enabled or v_tax_rate = 0 then 0
    when v_tax_mode = 'inclusive' then round(v_discounted_amount - v_taxable_base, 2)
    else round(v_taxable_base * v_tax_rate / 100, 2)
  end;
  v_total := case
    when v_tax_mode = 'inclusive' then v_discounted_amount
    else round(v_discounted_amount + v_tax_amount, 2)
  end;

  v_payment_allocations := case
    when pg_catalog.jsonb_typeof(p_payload->'payment_allocations') = 'array'
      then p_payload->'payment_allocations'
    when v_received > 0 then pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('method', v_payment_method, 'amount', least(v_received, v_total))
    )
    else '[]'::jsonb
  end;

  if pg_catalog.jsonb_array_length(v_payment_allocations) > 10 then
    raise exception 'A sale can have at most 10 payment allocations';
  end if;

  v_cash_received := case
    when pg_catalog.jsonb_typeof(p_payload->'payment_allocations') = 'array'
      then coalesce(nullif(p_payload->>'cash_received','')::numeric, 0)
    when v_payment_method = 'cash' then v_received
    else 0
  end;
  if v_cash_received < 0 or v_cash_received > 999999999999 then
    raise exception 'Physical cash received amount is invalid';
  end if;

  v_applied := 0;
  v_cash_applied := 0;
  v_payment_count := 0;
  v_normalized_payment_allocations := '[]'::jsonb;
  for v_payment_entry in
    select value from pg_catalog.jsonb_array_elements(v_payment_allocations)
  loop
    v_payment_method_input := lower(pg_catalog.btrim(coalesce(v_payment_entry->>'method','')));
    v_payment_amount := round(coalesce(nullif(v_payment_entry->>'amount','')::numeric,0),2);
    if v_payment_method_input not in ('cash','jazzcash','easypaisa','bank','card','other')
       or v_payment_amount <= 0 or v_payment_amount > 999999999999 then
      raise exception 'Each payment needs a supported method and a positive amount';
    end if;
    v_payment_count := v_payment_count + 1;
    v_applied := round(v_applied + v_payment_amount,2);
    if v_payment_method_input = 'cash' then
      v_cash_applied := round(v_cash_applied + v_payment_amount,2);
    end if;
    v_normalized_payment_allocations := v_normalized_payment_allocations ||
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'method',v_payment_method_input,'amount',v_payment_amount
      ));
  end loop;

  if v_applied > v_total then
    raise exception 'Payment allocations cannot exceed the invoice total';
  end if;
  if pg_catalog.jsonb_typeof(p_payload->'payment_allocations') = 'array'
     and round(v_received,2) <> v_applied then
    raise exception 'Received total must equal the sum of payment allocations';
  end if;
  if v_cash_received < v_cash_applied then
    raise exception 'Cash received cannot be less than the cash allocation';
  end if;
  if v_cash_applied = 0 and v_cash_received > 0 then
    raise exception 'Physical cash received requires a cash payment allocation';
  end if;

  if v_payment_count = 1 then
    v_payment_method := v_normalized_payment_allocations->0->>'method';
  elsif v_payment_count > 1 then
    v_payment_method := 'other';
  end if;

  v_received := v_applied;
  v_change := greatest(round(v_cash_received - v_cash_applied,2),0);
  v_remaining := greatest(round(v_total - v_applied,2),0);
  v_loyalty_points := case when v_customer_id is null then 0 else floor(v_taxable_base / 100)::integer end;
  v_profit := round(v_taxable_base - v_cost,2);
$new$;
  v_old_sales_insert text := $old$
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
$old$;
  v_new_sales_insert text := $new$
  insert into public.sales (
    business_id, branch_id, customer_id, invoice_number, customer_name,
    subtotal, discount, total, received, remaining, change_amount,
    cost, profit, notes, manual_discount, voucher_discount, voucher_code,
    loyalty_points_earned, payment_method, customer_phone, customer_address,
    taxable_base, tax_amount, tax_rate, tax_label, tax_mode
  ) values (
    p_business_id, v_branch_id, v_customer_id, v_invoice_number,
    coalesce(v_customer_name, (select c.name from public.customers c where c.id = v_customer_id and c.business_id = p_business_id)),
    v_subtotal, v_discount, v_total, v_applied, v_remaining, v_change,
    v_cost, v_profit, nullif(p_payload->>'notes', ''), v_manual_discount,
    v_voucher_discount, v_voucher_code, v_loyalty_points, v_payment_method,
    v_customer_phone, v_customer_address,
    v_taxable_base, v_tax_amount, case when v_tax_enabled then v_tax_rate else 0 end,
    v_tax_label, v_tax_mode
  ) returning id into v_sale_id;
$new$;
  v_old_line_block text := $old$
    v_line_gross := round(v_product.sale_price * v_qty, 2);
    v_discount_cumulative := v_discount_cumulative + v_line_gross;
    v_line_discount := case
      when v_subtotal = 0 then 0
      else round(v_discount * v_discount_cumulative / v_subtotal, 2) - v_discount_allocated
    end;
    v_discount_allocated := v_discount_allocated + v_line_discount;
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
$old$;
  v_new_line_block text := $new$
    v_line_gross := round(v_product.sale_price * v_qty, 2);
    v_discount_cumulative := v_discount_cumulative + v_line_gross;
    v_line_discount := case
      when v_subtotal = 0 then 0
      else round(v_discount * v_discount_cumulative / v_subtotal, 2) - v_discount_allocated
    end;
    v_discount_allocated := v_discount_allocated + v_line_discount;
    v_line_total := greatest(0, v_line_gross - v_line_discount);
    v_tax_cumulative := v_tax_cumulative + v_line_total;
    v_line_tax := case
      when v_discounted_amount = 0 or v_tax_amount = 0 then 0
      else round(v_tax_amount * v_tax_cumulative / v_discounted_amount,2) - v_tax_allocated
    end;
    v_tax_allocated := v_tax_allocated + v_line_tax;
    v_line_total := case when v_tax_mode='inclusive' then v_line_total else round(v_line_total + v_line_tax,2) end;
    v_line_cost := round(v_product.purchase_price * v_qty, 2);
    v_line_profit := round(v_line_total - v_line_tax - v_line_cost, 2);

    insert into public.sale_items (
      business_id, sale_id, product_id, product_name, product_code,
      quantity, unit_price, purchase_price, discount, line_total,
      line_cost, line_profit, tax_amount
    ) values (
      p_business_id, v_sale_id, v_product.id, v_product.name, v_product.code,
      v_qty, v_product.sale_price, v_product.purchase_price,
      v_line_discount, v_line_total, v_line_cost, v_line_profit, v_line_tax
    );
$new$;
  v_old_payment_block text := $old$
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
      payment_method, source_table, source_id, source_event_id, idempotency_key,
      created_by, reference, party_label, metadata
    ) values (
      p_business_id, v_branch_id, 'sale_receipt', 'in', v_applied,
      v_payment_method, 'sales', v_sale_id, (select sp.id from public.sale_payments sp where sp.business_id=p_business_id and sp.sale_id=v_sale_id and sp.idempotency_key=p_idempotency_key), p_idempotency_key,
      v_user_id, v_invoice_number, v_customer_name,
      jsonb_build_object('sale_id', v_sale_id, 'change_amount', v_change)
    );
  end if;
$old$;
  v_new_payment_block text := $new$
  if v_applied > 0 then
    for v_payment_entry in select value from pg_catalog.jsonb_array_elements(v_normalized_payment_allocations)
    loop
      v_payment_loop_index := v_payment_loop_index + 1;
      v_payment_method_input := v_payment_entry->>'method';
      v_payment_amount := (v_payment_entry->>'amount')::numeric;
      v_payment_event_key := case when v_payment_count = 1 then p_idempotency_key else gen_random_uuid() end;

      insert into public.sale_payments (
        business_id, sale_id, entry_type, amount, payment_method,
        idempotency_key, received_by
      ) values (
        p_business_id, v_sale_id, 'receipt', v_payment_amount, v_payment_method_input,
        v_payment_event_key, v_user_id
      ) returning id into v_payment_event_id;

      insert into public.cash_ledger_entries (
        business_id, branch_id, entry_type, direction, amount,
        payment_method, source_table, source_id, source_event_id, idempotency_key,
        created_by, reference, party_label, metadata
      ) values (
        p_business_id, v_branch_id, 'sale_receipt', 'in', v_payment_amount,
        v_payment_method_input, 'sales', v_sale_id, v_payment_event_id, v_payment_event_key,
        v_user_id, v_invoice_number, v_customer_name,
        pg_catalog.jsonb_build_object(
          'sale_id', v_sale_id,
          'change_amount', case when v_payment_method_input = 'cash' then v_change else 0 end
        )
      );

      v_payment_event_keys := v_payment_event_keys || pg_catalog.jsonb_build_array(v_payment_event_key::text);
    end loop;
  end if;
$new$;
  v_old_result text := $old$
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
$old$;
  v_new_result text := $new$
  v_existing := pg_catalog.jsonb_build_object(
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
    'cash_received', v_cash_received,
    'payment_allocations', v_normalized_payment_allocations,
    'payment_event_keys', v_payment_event_keys,
    'taxable_base', v_taxable_base,
    'tax_amount', v_tax_amount,
    'tax_rate', case when v_tax_enabled then v_tax_rate else 0 end,
    'tax_label', v_tax_label,
    'tax_mode', v_tax_mode,
    'cost', v_cost,
    'profit', v_profit,
    'manual_discount', v_manual_discount,
    'voucher_discount', v_voucher_discount,
    'voucher_code', v_voucher_code,
    'loyalty_points_earned', v_loyalty_points
  );
$new$;
  v_old_replay_guard text := $old$
      if (coalesce(nullif(v_existing->>'received','')::numeric,0) > 0) and not exists (
        select 1
        from public.sale_payments sp
        join public.cash_ledger_entries l
          on l.business_id=sp.business_id
         and l.idempotency_key=sp.idempotency_key
         and l.branch_id=v_branch_id
         and l.source_event_id=sp.id
         and l.source_table='sales'
         and l.source_id=sp.sale_id
         and l.entry_type='sale_receipt'
         and l.direction='in'
         and l.amount=sp.amount
         and l.payment_method=sp.payment_method
        where sp.business_id=p_business_id
          and sp.sale_id=(v_existing->>'sale_id')::uuid
          and sp.idempotency_key=p_idempotency_key
          and sp.entry_type='receipt'
          and sp.amount=(v_existing->>'received')::numeric
      ) then
        raise exception 'Existing POS receipt is missing matching cash ledger evidence';
      end if;
$old$;
  v_new_replay_guard text := $new$
      if (coalesce(nullif(v_existing->>'received','')::numeric,0) > 0) then
        if pg_catalog.jsonb_typeof(v_existing->'payment_event_keys') = 'array' then
          select count(*), coalesce(sum(sp.amount),0)
            into v_verified_payment_count, v_verified_payment_total
          from pg_catalog.jsonb_array_elements_text(v_existing->'payment_event_keys') k(value)
          join public.sale_payments sp
            on sp.business_id=p_business_id
           and sp.sale_id=(v_existing->>'sale_id')::uuid
           and sp.idempotency_key=k.value::uuid
           and sp.entry_type='receipt'
          join public.cash_ledger_entries l
            on l.business_id=sp.business_id
           and l.idempotency_key=sp.idempotency_key
           and l.branch_id=v_branch_id
           and l.source_event_id=sp.id
           and l.source_table='sales'
           and l.source_id=sp.sale_id
           and l.entry_type='sale_receipt'
           and l.direction='in'
           and l.amount=sp.amount
           and l.payment_method=sp.payment_method;
          v_expected_payment_count := pg_catalog.jsonb_array_length(v_existing->'payment_event_keys');
          if v_verified_payment_count <> v_expected_payment_count
             or round(v_verified_payment_total,2) <> round((v_existing->>'received')::numeric,2) then
            raise exception 'Existing POS receipt is missing matching cash ledger evidence';
          end if;
        elsif not exists (
          select 1
          from public.sale_payments sp
          join public.cash_ledger_entries l
            on l.business_id=sp.business_id
           and l.idempotency_key=sp.idempotency_key
           and l.branch_id=v_branch_id
           and l.source_event_id=sp.id
           and l.source_table='sales'
           and l.source_id=sp.sale_id
           and l.entry_type='sale_receipt'
           and l.direction='in'
           and l.amount=sp.amount
           and l.payment_method=sp.payment_method
          where sp.business_id=p_business_id
            and sp.sale_id=(v_existing->>'sale_id')::uuid
            and sp.idempotency_key=p_idempotency_key
            and sp.entry_type='receipt'
            and sp.amount=(v_existing->>'received')::numeric
        ) then
          raise exception 'Existing POS receipt is missing matching cash ledger evidence';
        end if;
      end if;
$new$;
begin
  v_definition := pg_catalog.pg_get_functiondef('public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure);
  if pg_catalog.strpos(v_definition, 'payment_event_keys') > 0
     and pg_catalog.strpos(v_definition, 'taxable_base') > 0 then
    return;
  end if;

  if pg_catalog.strpos(v_definition, v_old_declarations) = 0
     or pg_catalog.strpos(v_definition, v_old_totals) = 0
     or pg_catalog.strpos(v_definition, v_old_sales_insert) = 0
     or pg_catalog.strpos(v_definition, v_old_line_block) = 0
     or pg_catalog.strpos(v_definition, v_old_payment_block) = 0
     or pg_catalog.strpos(v_definition, v_old_result) = 0
     or pg_catalog.strpos(v_definition, v_old_replay_guard) = 0 then
    raise exception 'Expected current-main POS RPC anchors missing (declarations %, totals %, sales insert %, line block %, payment block %, result %, replay guard %); no POS tax/split-tender changes applied',
      pg_catalog.strpos(v_definition, v_old_declarations) > 0,
      pg_catalog.strpos(v_definition, v_old_totals) > 0,
      pg_catalog.strpos(v_definition, v_old_sales_insert) > 0,
      pg_catalog.strpos(v_definition, v_old_line_block) > 0,
      pg_catalog.strpos(v_definition, v_old_payment_block) > 0,
      pg_catalog.strpos(v_definition, v_old_result) > 0,
      pg_catalog.strpos(v_definition, v_old_replay_guard) > 0;
  end if;

  v_definition := pg_catalog.replace(v_definition, v_old_declarations, v_new_declarations);
  v_definition := pg_catalog.replace(v_definition, v_old_totals, v_new_totals);
  v_definition := pg_catalog.replace(v_definition, v_old_sales_insert, v_new_sales_insert);
  v_definition := pg_catalog.replace(v_definition, v_old_line_block, v_new_line_block);
  v_definition := pg_catalog.replace(v_definition, v_old_payment_block, v_new_payment_block);
  v_definition := pg_catalog.replace(v_definition, v_old_result, v_new_result);
  v_definition := pg_catalog.replace(v_definition, v_old_replay_guard, v_new_replay_guard);
  execute v_definition;
end
$migration$;

revoke all on function public.commit_pos_sale(uuid,uuid,jsonb) from public, anon;
grant execute on function public.commit_pos_sale(uuid,uuid,jsonb) to authenticated;
