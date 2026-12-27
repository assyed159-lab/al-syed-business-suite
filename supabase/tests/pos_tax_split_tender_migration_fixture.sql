-- Disposable schema used only to validate tax migration anchors and PostgreSQL syntax.
create role anon nologin;
create role authenticated nologin;

create table public.business_settings (business_id uuid primary key);
create table public.sales (id uuid primary key);
create table public.sale_items (id uuid primary key);
create table public.sales_returns (id uuid primary key);
create table public.sales_return_items (id uuid primary key);
create table public.sales_exchanges (id uuid primary key);
create table public.sales_exchange_items (id uuid primary key);

create or replace function public.commit_pos_sale(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql as $function$
begin
/*
  v_loyalty_points integer := 0;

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
      v_payment_method, 'sales', v_sale_id,
      (select sp.id from public.sale_payments sp where sp.business_id=p_business_id and sp.sale_id=v_sale_id and sp.idempotency_key=p_idempotency_key),
      p_idempotency_key,
      v_user_id, v_invoice_number, v_customer_name,
      pg_catalog.jsonb_build_object('sale_id', v_sale_id, 'change_amount', v_change)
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

*/
return '{}'::jsonb;
end;
$function$;

create or replace function public.commit_sales_return(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql as $function$
begin
/*
  v_total_cost numeric(14,2) := 0;

    v_item_amount := round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_item_cost := round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    v_total_amount := v_total_amount+v_item_amount;
    v_total_cost := v_total_cost+v_item_cost;


  v_new_profit := round(v_new_total-v_new_cost,2);
  v_new_points := case when v_sale.customer_id is null then 0 else floor(v_new_total/100)::integer end;


  insert into public.sales_returns(
    business_id,branch_id,sale_id,invoice_number,customer_id,customer_name,
    amount,applied_to_due,refund_amount,refund_method,refund_status,
    reason,restocked,idempotency_key,created_by
  ) values (
    p_business_id,v_branch_id,v_sale_id,v_sale.invoice_number,v_sale.customer_id,
    v_sale.customer_name,v_total_amount,v_applied_to_due,v_refund_amount,
    case when v_refund_amount>0 then v_refund_method else null end,
    case when v_refund_amount>0 then 'pending_manual_refund' else 'not_required' end,
    v_reason,v_restock,p_idempotency_key,v_user_id
  ) returning id into v_return_id;


    v_item_amount := round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_item_cost := round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    update public.sale_items
      set returned_quantity=returned_quantity+v_qty
    where id=v_sale_item.id and business_id=p_business_id;


    insert into public.sales_return_items(
      business_id,return_id,sale_item_id,product_id,product_name,product_code,
      quantity,amount,cost,restocked
    ) values (
      p_business_id,v_return_id,v_sale_item.id,v_sale_item.product_id,
      v_sale_item.product_name,v_sale_item.product_code,v_qty,
      v_item_amount,v_item_cost,v_restock
    );


  update public.sales
    set total=v_new_total,
        received=v_new_received,
        remaining=v_new_remaining,
        cost=v_new_cost,
        profit=v_new_profit,
        loyalty_points_earned=v_new_points
  where id=v_sale_id and business_id=p_business_id;


    'invoice_number',v_sale.invoice_number,'amount',v_total_amount,
    'applied_to_due',v_applied_to_due,'refund_amount',v_refund_amount,

*/
return '{}'::jsonb;
end;
$function$;

create or replace function public.commit_sales_exchange(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql as $function$
begin
/*
  v_return_cost numeric(14,2):=0;

    v_return_value:=v_return_value+round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_return_cost:=v_return_cost+round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);


  v_replacement_value:=round(v_replacement_value,2);
  v_replacement_cost:=round(v_replacement_cost,2);
  if v_replacement_value<=0 then raise exception 'Replacement value must be positive'; end if;
  if v_payment>greatest(round(v_sale.remaining-v_return_value+v_replacement_value,2),0) then
    raise exception 'Payment exceeds exchange amount due';
  end if;
  v_credit:=greatest(round(v_return_value-v_sale.remaining-v_replacement_value,2),0);
  if v_credit>0 and v_customer_id is null then
    raise exception 'Walk-in invoice cannot receive customer store credit; attach a customer first';
  end if;


  v_new_total:=greatest(round(v_sale.total-v_return_value+v_replacement_value,2),0);
  v_new_received:=greatest(round(v_sale.received+v_payment-v_credit,2),0);
  v_new_due:=greatest(round(v_new_total-v_new_received,2),0);
  v_new_cost:=greatest(round(v_sale.cost-v_return_cost+v_replacement_cost,2),0);
  v_new_profit:=round(v_new_total-v_new_cost,2);
  v_new_points:=case when v_customer_id is null then 0 else floor(v_new_total/100)::integer end;


  insert into public.sales_exchanges(
    business_id,branch_id,sale_id,invoice_number,customer_id,customer_name,
    return_value,replacement_value,payment_received,payment_method,customer_credit,
    old_due,new_due,reason,idempotency_key,created_by
  ) values(
    p_business_id,v_branch_id,v_sale_id,v_sale.invoice_number,v_customer_id,v_sale.customer_name,
    v_return_value,v_replacement_value,v_payment,case when v_payment>0 then v_method else null end,
    v_credit,v_sale.remaining,v_new_due,coalesce(nullif(p_payload->>'reason',''),'Exchange'),
    p_idempotency_key,v_user_id
  ) returning id into v_exchange_id;


    v_amount:=round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_cost:=round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    update public.sale_items set returned_quantity=returned_quantity+v_qty
    where id=v_sale_item.id and business_id=p_business_id;
    update public.products set quantity=quantity+v_qty,updated_at=now()
    where id=v_sale_item.product_id and business_id=p_business_id and branch_id=v_branch_id;
    insert into public.sales_exchange_items(business_id,exchange_id,item_type,sale_item_id,product_id,product_name,product_code,quantity,unit_price,line_total,line_cost)
    values(p_business_id,v_exchange_id,'returned',v_sale_item.id,v_sale_item.product_id,v_sale_item.product_name,v_sale_item.product_code,
      v_qty,v_sale_item.unit_price,v_amount,v_cost);


    v_amount:=round(v_product.sale_price*v_qty,2);
    v_cost:=round(v_product.purchase_price*v_qty,2);
    update public.products set quantity=quantity-v_qty,updated_at=now()
    where id=v_product.id and business_id=p_business_id and branch_id=v_branch_id;
    insert into public.sale_items(
      business_id,sale_id,product_id,product_name,product_code,quantity,unit_price,purchase_price,discount,line_total,line_cost,line_profit
    ) values(
      p_business_id,v_sale_id,v_product.id,v_product.name,v_product.code,v_qty,v_product.sale_price,v_product.purchase_price,
      0,v_amount,v_cost,round(v_amount-v_cost,2)
    );
    insert into public.sales_exchange_items(business_id,exchange_id,item_type,product_id,product_name,product_code,quantity,unit_price,line_total,line_cost)
    values(p_business_id,v_exchange_id,'replacement',v_product.id,v_product.name,v_product.code,v_qty,v_product.sale_price,v_amount,v_cost);


  update public.sales set total=v_new_total,received=v_new_received,remaining=v_new_due,
    cost=v_new_cost,profit=v_new_profit,loyalty_points_earned=v_new_points
  where id=v_sale_id and business_id=p_business_id;


    'return_value',v_return_value,'replacement_value',v_replacement_value,
    'payment_received',v_payment,'customer_credit',v_credit,'credit_id',v_credit_id,

*/
return '{}'::jsonb;
end;
$function$;
