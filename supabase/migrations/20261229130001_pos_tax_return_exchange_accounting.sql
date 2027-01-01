-- Tax-aware return and exchange accounting.
-- Depends on 20261229130000_pos_tax_split_tender_foundation.sql.
-- Draft-only: never apply until the complete disposable PostgreSQL suite passes.

do $returns$
declare
  v_definition text;
  v_old_decl text := '  v_total_cost numeric(14,2) := 0;';
  v_new_decl text := $decl$
  v_total_cost numeric(14,2) := 0;
  v_total_tax numeric(14,2) := 0;
  v_item_tax numeric(14,2) := 0;
  v_new_tax numeric(14,2) := 0;
$decl$;
  v_old_validation text := $old$
    v_item_amount := round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_item_cost := round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    v_total_amount := v_total_amount+v_item_amount;
    v_total_cost := v_total_cost+v_item_cost;
$old$;
  v_new_validation text := $new$
    v_item_amount := round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_item_cost := round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    v_item_tax := greatest(
      round(v_sale_item.tax_amount * (v_sale_item.returned_quantity + v_qty) / v_sale_item.quantity,2)
        - v_sale_item.returned_tax_amount,
      0
    );
    v_total_amount := v_total_amount+v_item_amount;
    v_total_cost := v_total_cost+v_item_cost;
    v_total_tax := v_total_tax+v_item_tax;
$new$;
  v_old_profit text := $old$
  v_new_profit := round(v_new_total-v_new_cost,2);
  v_new_points := case when v_sale.customer_id is null then 0 else floor(v_new_total/100)::integer end;
$old$;
  v_new_profit text := $new$
  v_new_tax := greatest(round(v_sale.tax_amount-v_total_tax,2),0);
  v_new_profit := round(v_new_total-v_new_tax-v_new_cost,2);
  v_new_points := case when v_sale.customer_id is null then 0 else floor(greatest(v_new_total-v_new_tax,0)/100)::integer end;
$new$;
  v_old_return_insert text := $old$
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
$old$;
  v_new_return_insert text := $new$
  insert into public.sales_returns(
    business_id,branch_id,sale_id,invoice_number,customer_id,customer_name,
    amount,tax_amount,applied_to_due,refund_amount,refund_method,refund_status,
    reason,restocked,idempotency_key,created_by
  ) values (
    p_business_id,v_branch_id,v_sale_id,v_sale.invoice_number,v_sale.customer_id,
    v_sale.customer_name,v_total_amount,v_total_tax,v_applied_to_due,v_refund_amount,
    case when v_refund_amount>0 then v_refund_method else null end,
    case when v_refund_amount>0 then 'pending_manual_refund' else 'not_required' end,
    v_reason,v_restock,p_idempotency_key,v_user_id
  ) returning id into v_return_id;
$new$;
  v_old_return_line text := $old$
    v_item_amount := round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_item_cost := round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    update public.sale_items
      set returned_quantity=returned_quantity+v_qty
    where id=v_sale_item.id and business_id=p_business_id;
$old$;
  v_new_return_line text := $new$
    v_item_amount := round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_item_cost := round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    v_item_tax := greatest(
      round(v_sale_item.tax_amount * (v_sale_item.returned_quantity + v_qty) / v_sale_item.quantity,2)
        - v_sale_item.returned_tax_amount,
      0
    );
    update public.sale_items
      set returned_quantity=returned_quantity+v_qty,
          returned_tax_amount=returned_tax_amount+v_item_tax
    where id=v_sale_item.id and business_id=p_business_id;
$new$;
  v_old_return_item_insert text := $old$
    insert into public.sales_return_items(
      business_id,return_id,sale_item_id,product_id,product_name,product_code,
      quantity,amount,cost,restocked
    ) values (
      p_business_id,v_return_id,v_sale_item.id,v_sale_item.product_id,
      v_sale_item.product_name,v_sale_item.product_code,v_qty,
      v_item_amount,v_item_cost,v_restock
    );
$old$;
  v_new_return_item_insert text := $new$
    insert into public.sales_return_items(
      business_id,return_id,sale_item_id,product_id,product_name,product_code,
      quantity,amount,tax_amount,cost,restocked
    ) values (
      p_business_id,v_return_id,v_sale_item.id,v_sale_item.product_id,
      v_sale_item.product_name,v_sale_item.product_code,v_qty,
      v_item_amount,v_item_tax,v_item_cost,v_restock
    );
$new$;
  v_old_sales_update text := $old$
  update public.sales
    set total=v_new_total,
        received=v_new_received,
        remaining=v_new_remaining,
        cost=v_new_cost,
        profit=v_new_profit,
        loyalty_points_earned=v_new_points
  where id=v_sale_id and business_id=p_business_id;
$old$;
  v_new_sales_update text := $new$
  update public.sales
    set total=v_new_total,
        taxable_base=greatest(round(v_new_total-v_new_tax,2),0),
        tax_amount=v_new_tax,
        received=v_new_received,
        remaining=v_new_remaining,
        cost=v_new_cost,
        profit=v_new_profit,
        loyalty_points_earned=v_new_points
  where id=v_sale_id and business_id=p_business_id;
$new$;
  v_old_result text := $old$
    'invoice_number',v_sale.invoice_number,'amount',v_total_amount,
    'applied_to_due',v_applied_to_due,'refund_amount',v_refund_amount,
$old$;
  v_new_result text := $new$
    'invoice_number',v_sale.invoice_number,'amount',v_total_amount,'tax_amount',v_total_tax,
    'applied_to_due',v_applied_to_due,'refund_amount',v_refund_amount,
$new$;
begin
  v_definition := pg_catalog.pg_get_functiondef('public.commit_sales_return(uuid,uuid,jsonb)'::regprocedure);
  if pg_catalog.strpos(v_definition,'v_total_tax := v_total_tax+v_item_tax') > 0 then return; end if;

  if pg_catalog.strpos(v_definition,v_old_decl)=0
     or pg_catalog.strpos(v_definition,v_old_validation)=0
     or pg_catalog.strpos(v_definition,v_old_profit)=0
     or pg_catalog.strpos(v_definition,v_old_return_insert)=0
     or pg_catalog.strpos(v_definition,v_old_return_line)=0
     or pg_catalog.strpos(v_definition,v_old_return_item_insert)=0
     or pg_catalog.strpos(v_definition,v_old_sales_update)=0
     or pg_catalog.strpos(v_definition,v_old_result)=0 then
    raise exception 'Expected current sales-return RPC anchors not found; tax return migration aborted';
  end if;

  v_definition := pg_catalog.replace(v_definition,v_old_decl,v_new_decl);
  v_definition := pg_catalog.replace(v_definition,v_old_validation,v_new_validation);
  v_definition := pg_catalog.replace(v_definition,v_old_profit,v_new_profit);
  v_definition := pg_catalog.replace(v_definition,v_old_return_insert,v_new_return_insert);
  v_definition := pg_catalog.replace(v_definition,v_old_return_line,v_new_return_line);
  v_definition := pg_catalog.replace(v_definition,v_old_return_item_insert,v_new_return_item_insert);
  v_definition := pg_catalog.replace(v_definition,v_old_sales_update,v_new_sales_update);
  v_definition := pg_catalog.replace(v_definition,v_old_result,v_new_result);
  execute v_definition;
end
$returns$;

do $exchanges$
declare
  v_definition text;
  v_old_decl text := '  v_return_cost numeric(14,2):=0;';
  v_new_decl text := $decl$
  v_return_cost numeric(14,2):=0;
  v_return_tax numeric(14,2):=0;
  v_item_tax numeric(14,2):=0;
  v_new_tax numeric(14,2):=0;
  v_replacement_base_value numeric(14,2):=0;
  v_replacement_taxable_base numeric(14,2):=0;
  v_replacement_tax numeric(14,2):=0;
  v_line_tax numeric(14,2):=0;
  v_tax_cumulative numeric(14,2):=0;
  v_tax_allocated numeric(14,2):=0;
  v_line_total numeric(14,2):=0;
$decl$;
  v_old_return_calc text := $old$
    v_return_value:=v_return_value+round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_return_cost:=v_return_cost+round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
$old$;
  v_new_return_calc text := $new$
    v_return_value:=v_return_value+round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_return_cost:=v_return_cost+round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    v_item_tax:=greatest(
      round(v_sale_item.tax_amount*(v_sale_item.returned_quantity+v_qty)/v_sale_item.quantity,2)
        -v_sale_item.returned_tax_amount,
      0
    );
    v_return_tax:=v_return_tax+v_item_tax;
$new$;
  v_old_exchange_validation text := $old$
  if v_replacement_value<=0 then raise exception 'Replacement value must be positive'; end if;
  if v_payment>greatest(v_sale.remaining+v_replacement_value-v_return_value,0) then
    raise exception 'Payment exceeds exchange amount due';
  end if;
  v_credit:=greatest(round(v_return_value-v_sale.remaining-v_replacement_value,2),0);
  if v_credit>0 and v_customer_id is null then
    raise exception 'Walk-in invoice cannot receive customer store credit; attach a customer first';
  end if;
$old$;
  v_new_exchange_validation text := $new$
  -- Payment and credit checks are deferred until replacement tax is included.
$new$;
  v_old_replacement_round text := $old$
  v_replacement_value:=round(v_replacement_value,2);
  v_replacement_cost:=round(v_replacement_cost,2);
$old$;
  v_new_replacement_round text := $new$
  v_replacement_base_value:=round(v_replacement_value,2);
  v_replacement_taxable_base:=v_replacement_base_value;
  if v_sale.tax_rate>0 then
    if v_sale.tax_mode='inclusive' then
      v_replacement_taxable_base:=round(v_replacement_base_value/(1+v_sale.tax_rate/100),2);
      v_replacement_tax:=round(v_replacement_base_value-v_replacement_taxable_base,2);
    else
      v_replacement_tax:=round(v_replacement_base_value*v_sale.tax_rate/100,2);
    end if;
  end if;
  v_replacement_value:=case
    when v_sale.tax_mode='inclusive' then v_replacement_base_value
    else round(v_replacement_base_value+v_replacement_tax,2)
  end;
  v_replacement_cost:=round(v_replacement_cost,2);
  if v_replacement_value<=0 then raise exception 'Replacement value must be positive'; end if;
  if v_payment>greatest(round(v_sale.remaining-v_return_value+v_replacement_value,2),0) then
    raise exception 'Payment exceeds exchange amount due';
  end if;
  v_credit:=greatest(round(v_return_value-v_sale.remaining-v_replacement_value,2),0);
  if v_credit>0 and v_customer_id is null then
    raise exception 'Walk-in invoice cannot receive customer store credit; attach a customer first';
  end if;
$new$;
  v_old_totals text := $old$
  v_new_total:=greatest(round(v_sale.total-v_return_value+v_replacement_value,2),0);
  v_new_received:=greatest(round(v_sale.received+v_payment-v_credit,2),0);
  v_new_due:=greatest(round(v_new_total-v_new_received,2),0);
  v_new_cost:=greatest(round(v_sale.cost-v_return_cost+v_replacement_cost,2),0);
  v_new_profit:=round(v_new_total-v_new_cost,2);
  v_new_points:=case when v_customer_id is null then 0 else floor(v_new_total/100)::integer end;
$old$;
  v_new_totals text := $new$
  v_new_total:=greatest(round(v_sale.total-v_return_value+v_replacement_value,2),0);
  v_new_tax:=greatest(round(v_sale.tax_amount-v_return_tax+v_replacement_tax,2),0);
  v_new_received:=greatest(round(v_sale.received+v_payment-v_credit,2),0);
  v_new_due:=greatest(round(v_new_total-v_new_received,2),0);
  v_new_cost:=greatest(round(v_sale.cost-v_return_cost+v_replacement_cost,2),0);
  v_new_profit:=round(v_new_total-v_new_tax-v_new_cost,2);
  v_new_points:=case when v_customer_id is null then 0 else floor(greatest(v_new_total-v_new_tax,0)/100)::integer end;
$new$;
  v_old_exchange_insert text := $old$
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
$old$;
  v_new_exchange_insert text := $new$
  insert into public.sales_exchanges(
    business_id,branch_id,sale_id,invoice_number,customer_id,customer_name,
    return_value,replacement_value,returned_tax_amount,replacement_tax_amount,
    payment_received,payment_method,customer_credit,old_due,new_due,reason,idempotency_key,created_by
  ) values(
    p_business_id,v_branch_id,v_sale_id,v_sale.invoice_number,v_customer_id,v_sale.customer_name,
    v_return_value,v_replacement_value,v_return_tax,v_replacement_tax,
    v_payment,case when v_payment>0 then v_method else null end,
    v_credit,v_sale.remaining,v_new_due,coalesce(nullif(p_payload->>'reason',''),'Exchange'),
    p_idempotency_key,v_user_id
  ) returning id into v_exchange_id;
$new$;
  v_old_return_loop text := $old$
    v_amount:=round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_cost:=round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    update public.sale_items set returned_quantity=returned_quantity+v_qty
    where id=v_sale_item.id and business_id=p_business_id;
    update public.products set quantity=quantity+v_qty,updated_at=now()
    where id=v_sale_item.product_id and business_id=p_business_id and branch_id=v_branch_id;
    insert into public.sales_exchange_items(business_id,exchange_id,item_type,sale_item_id,product_id,product_name,product_code,quantity,unit_price,line_total,line_cost)
    values(p_business_id,v_exchange_id,'returned',v_sale_item.id,v_sale_item.product_id,v_sale_item.product_name,v_sale_item.product_code,
      v_qty,v_sale_item.unit_price,v_amount,v_cost);
$old$;
  v_new_return_loop text := $new$
    v_amount:=round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_cost:=round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    v_item_tax:=greatest(
      round(v_sale_item.tax_amount*(v_sale_item.returned_quantity+v_qty)/v_sale_item.quantity,2)
        -v_sale_item.returned_tax_amount,
      0
    );
    update public.sale_items
      set returned_quantity=returned_quantity+v_qty,
          returned_tax_amount=returned_tax_amount+v_item_tax
    where id=v_sale_item.id and business_id=p_business_id;
    update public.products set quantity=quantity+v_qty,updated_at=now()
    where id=v_sale_item.product_id and business_id=p_business_id and branch_id=v_branch_id;
    insert into public.sales_exchange_items(
      business_id,exchange_id,item_type,sale_item_id,product_id,product_name,product_code,
      quantity,unit_price,line_total,line_cost,tax_amount
    ) values(
      p_business_id,v_exchange_id,'returned',v_sale_item.id,v_sale_item.product_id,
      v_sale_item.product_name,v_sale_item.product_code,v_qty,v_sale_item.unit_price,
      v_amount,v_cost,v_item_tax
    );
$new$;
  v_old_replacement_loop text := $old$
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
$old$;
  v_new_replacement_loop text := $new$
    v_amount:=round(v_product.sale_price*v_qty,2);
    v_cost:=round(v_product.purchase_price*v_qty,2);
    v_tax_cumulative:=v_tax_cumulative+v_amount;
    v_line_tax:=case
      when v_replacement_base_value=0 or v_replacement_tax=0 then 0
      else round(v_replacement_tax*v_tax_cumulative/v_replacement_base_value,2)-v_tax_allocated
    end;
    v_tax_allocated:=v_tax_allocated+v_line_tax;
    v_line_total:=case when v_sale.tax_mode='inclusive' then v_amount else round(v_amount+v_line_tax,2) end;
    update public.products set quantity=quantity-v_qty,updated_at=now()
    where id=v_product.id and business_id=p_business_id and branch_id=v_branch_id;
    insert into public.sale_items(
      business_id,sale_id,product_id,product_name,product_code,quantity,unit_price,purchase_price,
      discount,line_total,line_cost,line_profit,tax_amount
    ) values(
      p_business_id,v_sale_id,v_product.id,v_product.name,v_product.code,v_qty,
      v_product.sale_price,v_product.purchase_price,0,v_line_total,v_cost,
      round(v_line_total-v_line_tax-v_cost,2),v_line_tax
    );
    insert into public.sales_exchange_items(
      business_id,exchange_id,item_type,product_id,product_name,product_code,
      quantity,unit_price,line_total,line_cost,tax_amount
    ) values(
      p_business_id,v_exchange_id,'replacement',v_product.id,v_product.name,
      v_product.code,v_qty,v_product.sale_price,v_line_total,v_cost,v_line_tax
    );
$new$;
  v_old_sales_update text := $old$
  update public.sales set total=v_new_total,received=v_new_received,remaining=v_new_due,
    cost=v_new_cost,profit=v_new_profit,loyalty_points_earned=v_new_points
  where id=v_sale_id and business_id=p_business_id;
$old$;
  v_new_sales_update text := $new$
  update public.sales set total=v_new_total,
    taxable_base=greatest(round(v_new_total-v_new_tax,2),0),
    tax_amount=v_new_tax,
    received=v_new_received,remaining=v_new_due,
    cost=v_new_cost,profit=v_new_profit,loyalty_points_earned=v_new_points
  where id=v_sale_id and business_id=p_business_id;
$new$;
  v_old_result text := $old$
    'return_value',v_return_value,'replacement_value',v_replacement_value,
    'payment_received',v_payment,'customer_pays',greatest(v_sale.remaining+v_replacement_value-v_return_value,0),'customer_credit',v_credit,'credit_id',v_credit_id,
$old$;
  v_new_result text := $new$
    'return_value',v_return_value,'replacement_value',v_replacement_value,
    'returned_tax_amount',v_return_tax,'replacement_tax_amount',v_replacement_tax,
    'payment_received',v_payment,'customer_pays',greatest(v_sale.remaining+v_replacement_value-v_return_value,0),'customer_credit',v_credit,'credit_id',v_credit_id,
$new$;
begin
  v_definition := pg_catalog.pg_get_functiondef('public.commit_sales_exchange(uuid,uuid,jsonb)'::regprocedure);
  if pg_catalog.strpos(v_definition,'v_new_tax:=greatest(round(v_sale.tax_amount-v_return_tax+v_replacement_tax,2),0)') > 0 then return; end if;

  if pg_catalog.strpos(v_definition,v_old_decl)=0
     or pg_catalog.strpos(v_definition,v_old_return_calc)=0
     or pg_catalog.strpos(v_definition,v_old_exchange_validation)=0
     or pg_catalog.strpos(v_definition,v_old_replacement_round)=0
     or pg_catalog.strpos(v_definition,v_old_totals)=0
     or pg_catalog.strpos(v_definition,v_old_exchange_insert)=0
     or pg_catalog.strpos(v_definition,v_old_return_loop)=0
     or pg_catalog.strpos(v_definition,v_old_replacement_loop)=0
     or pg_catalog.strpos(v_definition,v_old_sales_update)=0
     or pg_catalog.strpos(v_definition,v_old_result)=0 then
    raise exception 'Expected current sales-exchange RPC anchors not found; tax exchange migration aborted';
  end if;

  v_definition := pg_catalog.replace(v_definition,v_old_decl,v_new_decl);
  v_definition := pg_catalog.replace(v_definition,v_old_return_calc,v_new_return_calc);
  v_definition := pg_catalog.replace(v_definition,v_old_exchange_validation,v_new_exchange_validation);
  v_definition := pg_catalog.replace(v_definition,v_old_replacement_round,v_new_replacement_round);
  v_definition := pg_catalog.replace(v_definition,v_old_totals,v_new_totals);
  v_definition := pg_catalog.replace(v_definition,v_old_exchange_insert,v_new_exchange_insert);
  v_definition := pg_catalog.replace(v_definition,v_old_return_loop,v_new_return_loop);
  v_definition := pg_catalog.replace(v_definition,v_old_replacement_loop,v_new_replacement_loop);
  v_definition := pg_catalog.replace(v_definition,v_old_sales_update,v_new_sales_update);
  v_definition := pg_catalog.replace(v_definition,v_old_result,v_new_result);
  execute v_definition;
end
$exchanges$;

revoke all on function public.commit_sales_return(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_sales_return(uuid,uuid,jsonb) to authenticated;
revoke all on function public.commit_sales_exchange(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_sales_exchange(uuid,uuid,jsonb) to authenticated;
