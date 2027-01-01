-- Real checkout behavior tests against the canonical commit_pos_sale RPC
-- after both tax/split-tender migrations have rewritten the function.
do $$
declare
  v_business uuid := '10000000-0000-0000-0000-000000000001';
  v_branch uuid := '20000000-0000-0000-0000-000000000001';
  v_product uuid := '30000000-0000-0000-0000-000000000001';
  v_user uuid := '40000000-0000-0000-0000-000000000001';
  v_key uuid := '50000000-0000-0000-0000-000000000001';
  v_inclusive_key uuid := '50000000-0000-0000-0000-000000000002';
  v_invalid_key uuid := '50000000-0000-0000-0000-000000000003';
  v_payload jsonb;
  v_result jsonb;
  v_retry jsonb;
  v_sale_id uuid;
  v_count integer;
  v_amount numeric(14,2);
  v_value numeric(14,2);
  v_cash numeric(14,2);
  v_jazzcash numeric(14,2);
  v_easypaisa numeric(14,2);
begin
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  insert into public.business_settings(business_id,pos_tax_enabled,pos_tax_rate,pos_tax_label,pos_tax_mode)
  values(v_business,true,10,'GST','exclusive');
  insert into public.products(id,business_id,branch_id,name,code,sale_price,purchase_price,quantity)
  values(v_product,v_business,v_branch,'Test item','T-001',100,40,5);

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,
    'customer_name','Disposable POS Test',
    'items',jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',2)),
    'received',220,
    'payment_allocations',jsonb_build_array(
      jsonb_build_object('method','cash','amount',100),
      jsonb_build_object('method','jazzcash','amount',50),
      jsonb_build_object('method','easypaisa','amount',70)
    ),
    'cash_received',110
  );
  v_result:=public.commit_pos_sale(v_business,v_key,v_payload);
  v_sale_id:=(v_result->>'sale_id')::uuid;

  if (v_result->>'total')::numeric<>220
     or (v_result->>'taxable_base')::numeric<>200
     or (v_result->>'tax_amount')::numeric<>20
     or (v_result->>'received')::numeric<>220
     or (v_result->>'change_amount')::numeric<>10 then
    raise exception 'Exclusive-tax split checkout totals or cash change are incorrect: %',v_result;
  end if;

  select count(*),coalesce(sum(amount),0)
    into v_count,v_amount
  from public.sale_payments where sale_id=v_sale_id;
  if v_count<>3 or v_amount<>220 then
    raise exception 'Split payment events are not persisted exactly once (count %, amount %)',v_count,v_amount;
  end if;

  select count(*),coalesce(sum(amount),0),coalesce(sum((metadata->>'change_amount')::numeric),0)
    into v_count,v_amount,v_value
  from public.cash_ledger_entries where source_id=v_sale_id and source_table='sales';
  if v_count<>3 or v_amount<>220 or v_value<>10 then
    raise exception 'Split cash-ledger evidence or change metadata is incorrect';
  end if;

  -- Cash Register must keep physical cash separate from wallet/bank receipts.
  select
    coalesce(sum(amount) filter (where payment_method='cash'),0),
    coalesce(sum(amount) filter (where payment_method='jazzcash'),0),
    coalesce(sum(amount) filter (where payment_method='easypaisa'),0)
  into v_cash,v_jazzcash,v_easypaisa
  from public.cash_ledger_entries
  where source_id=v_sale_id and source_table='sales' and direction='in';
  if v_cash<>100 or v_jazzcash<>50 or v_easypaisa<>70 then
    raise exception 'Cash Register payment-method balances are not separated correctly: cash %, JazzCash %, Easypaisa %',v_cash,v_jazzcash,v_easypaisa;
  end if;

  select quantity into v_value from public.products where id=v_product;
  if v_value<>3 then raise exception 'Stock was not decremented atomically'; end if;

  v_retry:=public.commit_pos_sale(v_business,v_key,v_payload);
  if v_retry->>'sale_id'<>v_result->>'sale_id' then
    raise exception 'Idempotent retry did not return the original sale';
  end if;
  select count(*) into v_count from public.sales where business_id=v_business;
  if v_count<>1 then raise exception 'Idempotent retry created a duplicate sale'; end if;
  select count(*) into v_count from public.sale_payments where sale_id=v_sale_id;
  if v_count<>3 then raise exception 'Idempotent retry duplicated payment events'; end if;

  update public.business_settings set pos_tax_mode='inclusive' where business_id=v_business;
  v_payload:=jsonb_build_object(
    'branch_id',v_branch,
    'items',jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',1)),
    'received',100,
    'payment_allocations',jsonb_build_array(jsonb_build_object('method','cash','amount',100)),
    'cash_received',100
  );
  v_result:=public.commit_pos_sale(v_business,v_inclusive_key,v_payload);
  if (v_result->>'total')::numeric<>100
     or (v_result->>'taxable_base')::numeric<>90.91
     or (v_result->>'tax_amount')::numeric<>9.09 then
    raise exception 'Inclusive-tax checkout totals are incorrect: %',v_result;
  end if;

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,
    'items',jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',1)),
    'received',110,
    'payment_allocations',jsonb_build_array(jsonb_build_object('method','cash','amount',110)),
    'cash_received',110
  );
  begin
    perform public.commit_pos_sale(v_business,v_invalid_key,v_payload);
    raise exception 'Overpayment allocation should have been rejected';
  exception when others then
    if sqlerrm='Overpayment allocation should have been rejected' then raise; end if;
    if position('Payment allocations cannot exceed the invoice total' in sqlerrm)=0 then raise; end if;
  end;
  if exists(select 1 from public.business_transaction_requests where idempotency_key=v_invalid_key)
     or (select quantity from public.products where id=v_product)<>2 then
    raise exception 'Rejected checkout left transaction or stock side effects';
  end if;
end
$$;

select 'POS checkout transaction behavior passed: exclusive/inclusive tax, split tender, cash change, stock and idempotent replay' as result;


-- Repeated partial returns must reverse the original line tax cumulatively
-- without rounding drift, restock correctly, or refund the same tax twice.
do $$
declare
  v_business uuid := '10000000-0000-0000-0000-000000000001';
  v_branch uuid := '20000000-0000-0000-0000-000000000001';
  v_user uuid := '40000000-0000-0000-0000-000000000001';
  v_sale_id uuid;
  v_item_id uuid;
  v_return_one uuid := '60000000-0000-0000-0000-000000000001';
  v_return_two uuid := '60000000-0000-0000-0000-000000000002';
  v_return_id uuid;
  v_payload jsonb;
  v_result jsonb;
  v_tax numeric(14,2);
  v_total numeric(14,2);
  v_base numeric(14,2);
  v_qty numeric(14,3);
  v_returned_tax numeric(14,2);
  v_count integer;
begin
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  select (result->>'sale_id')::uuid into v_sale_id
  from public.business_transaction_requests
  where operation='pos_sale'
    and idempotency_key='50000000-0000-0000-0000-000000000001';
  select id into v_item_id from public.sale_items where sale_id=v_sale_id;

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'sale_id',v_sale_id,'restock',true,
    'refund_method','cash',
    'items',jsonb_build_array(jsonb_build_object('sale_item_id',v_item_id,'quantity',1))
  );
  v_result:=public.commit_sales_return(v_business,v_return_one,v_payload);
  if (v_result->>'tax_amount')::numeric<>10
     or (v_result->>'amount')::numeric<>110
     or (v_result->>'refund_amount')::numeric<>110 then
    raise exception 'First partial return did not reverse the correct gross/tax amount: %',v_result;
  end if;
  select tax_amount,taxable_base,total into v_tax,v_base,v_total
  from public.sales where id=v_sale_id;
  if v_tax<>10 or v_base<>100 or v_total<>110 then
    raise exception 'First partial return left incorrect invoice tax totals';
  end if;
  select returned_tax_amount,returned_quantity into v_returned_tax,v_qty
  from public.sale_items where id=v_item_id;
  if v_returned_tax<>10 or v_qty<>1 then
    raise exception 'First partial return did not persist cumulative line tax';
  end if;

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'sale_id',v_sale_id,'restock',true,
    'refund_method','cash',
    'items',jsonb_build_array(jsonb_build_object('sale_item_id',v_item_id,'quantity',1))
  );
  v_result:=public.commit_sales_return(v_business,v_return_two,v_payload);
  v_return_id:=(v_result->>'return_id')::uuid;
  if (v_result->>'tax_amount')::numeric<>10
     or (v_result->>'amount')::numeric<>110 then
    raise exception 'Second partial return did not reverse only the remaining tax: %',v_result;
  end if;
  select tax_amount,taxable_base,total into v_tax,v_base,v_total
  from public.sales where id=v_sale_id;
  if v_tax<>0 or v_base<>0 or v_total<>0 then
    raise exception 'Fully returned invoice did not reach zero taxable base/tax/total';
  end if;
  select returned_tax_amount,returned_quantity into v_returned_tax,v_qty
  from public.sale_items where id=v_item_id;
  if v_returned_tax<>20 or v_qty<>2 then
    raise exception 'Repeated partial returns did not conserve original line tax';
  end if;
  select coalesce(sum(tax_amount),0) into v_tax
  from public.sales_returns where sale_id=v_sale_id;
  if v_tax<>20 then raise exception 'Return records do not conserve the original tax'; end if;
  v_result:=public.commit_sales_return(v_business,v_return_two,v_payload);
  if (v_result->>'return_id')::uuid<>v_return_id then
    raise exception 'Idempotent return replay did not return the original return';
  end if;
  select quantity into v_qty from public.products
  where id='30000000-0000-0000-0000-000000000001';
  if v_qty<>4 then raise exception 'Repeated return replay changed stock'; end if;
  select count(*) into v_count from public.sales_returns where sale_id=v_sale_id;
  if v_count<>2 then raise exception 'Idempotent return replay created a duplicate return'; end if;
end
$$;

-- Exchange replacement tax is included before payment-limit checks. A rejected
-- overpayment must roll back; a valid payment updates tax, profit, stock and ledger.
do $$
declare
  v_business uuid := '10000000-0000-0000-0000-000000000001';
  v_branch uuid := '20000000-0000-0000-0000-000000000001';
  v_product_a uuid := '30000000-0000-0000-0000-000000000001';
  v_product_b uuid := '30000000-0000-0000-0000-000000000002';
  v_user uuid := '40000000-0000-0000-0000-000000000001';
  v_sale_key uuid := '50000000-0000-0000-0000-000000000004';
  v_bad_exchange_key uuid := '70000000-0000-0000-0000-000000000001';
  v_exchange_key uuid := '70000000-0000-0000-0000-000000000002';
  v_sale_id uuid;
  v_item_id uuid;
  v_exchange_id uuid;
  v_payload jsonb;
  v_sale_result jsonb;
  v_result jsonb;
  v_total numeric(14,2);
  v_tax numeric(14,2);
  v_base numeric(14,2);
  v_received numeric(14,2);
  v_due numeric(14,2);
  v_profit numeric(14,2);
  v_qty_a numeric(14,3);
  v_qty_b numeric(14,3);
  v_count integer;
begin
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  update public.business_settings set pos_tax_mode='exclusive' where business_id=v_business;
  insert into public.products(id,business_id,branch_id,name,code,sale_price,purchase_price,quantity)
  values(v_product_b,v_business,v_branch,'Replacement item','R-002',150,60,5);

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,
    'items',jsonb_build_array(jsonb_build_object('product_id',v_product_a,'quantity',1)),
    'received',0
  );
  v_sale_result:=public.commit_pos_sale(v_business,v_sale_key,v_payload);
  v_sale_id:=(v_sale_result->>'sale_id')::uuid;
  select id into v_item_id from public.sale_items
  where sale_id=v_sale_id and product_id=v_product_a and returned_quantity=0;

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'sale_id',v_sale_id,'payment_received',166,
    'payment_method','cash',
    'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id',v_item_id,'quantity',1)),
    'replacement_items',jsonb_build_array(jsonb_build_object('product_id',v_product_b,'quantity',1))
  );
  begin
    perform public.commit_sales_exchange(v_business,v_bad_exchange_key,v_payload);
    raise exception 'Exchange payment above tax-adjusted amount should have been rejected';
  exception when others then
    if sqlerrm='Exchange payment above tax-adjusted amount should have been rejected' then raise; end if;
    if position('Payment exceeds exchange amount due' in sqlerrm)=0 then raise; end if;
  end;
  if exists(select 1 from public.business_transaction_requests where idempotency_key=v_bad_exchange_key)
     or exists(select 1 from public.sales_exchanges where sale_id=v_sale_id) then
    raise exception 'Rejected exchange left transaction records';
  end if;
  select quantity into v_qty_a from public.products where id=v_product_a;
  select quantity into v_qty_b from public.products where id=v_product_b;
  if v_qty_a<>3 or v_qty_b<>5 then raise exception 'Rejected exchange changed stock'; end if;

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'sale_id',v_sale_id,'payment_received',165,
    'payment_method','cash',
    'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id',v_item_id,'quantity',1)),
    'replacement_items',jsonb_build_array(jsonb_build_object('product_id',v_product_b,'quantity',1))
  );
  v_result:=public.commit_sales_exchange(v_business,v_exchange_key,v_payload);
  v_exchange_id:=(v_result->>'exchange_id')::uuid;
  if (v_result->>'replacement_value')::numeric<>165
     or (v_result->>'returned_tax_amount')::numeric<>10
     or (v_result->>'replacement_tax_amount')::numeric<>15
     or (v_result->>'customer_pays')::numeric<>165
     or (v_result->>'remaining')::numeric<>0 then
    raise exception 'Exchange result did not include replacement tax before payment settlement: %',v_result;
  end if;

  select total,tax_amount,taxable_base,received,remaining,profit
    into v_total,v_tax,v_base,v_received,v_due,v_profit
  from public.sales where id=v_sale_id;
  if v_total<>165 or v_tax<>15 or v_base<>150
     or v_received<>165 or v_due<>0 or v_profit<>90 then
    raise exception 'Exchange did not update invoice total/tax/base/payment/profit correctly';
  end if;
  select quantity into v_qty_a from public.products where id=v_product_a;
  select quantity into v_qty_b from public.products where id=v_product_b;
  if v_qty_a<>4 or v_qty_b<>4 then raise exception 'Exchange stock movements are incorrect'; end if;

  select count(*) into v_count from public.sales_exchange_items
  where exchange_id=v_exchange_id and tax_amount in (10,15);
  if v_count<>2 then raise exception 'Exchange line records do not contain both returned and replacement tax'; end if;
  select count(*) into v_count from public.cash_ledger_entries
  where source_table='sales_exchanges' and source_id=v_exchange_id and amount=165;
  if v_count<>1 then raise exception 'Exchange additional payment is missing its linked cash-ledger entry'; end if;
  select returned_tax_amount into v_tax from public.sale_items
  where id=v_item_id;
  if v_tax<>10 then raise exception 'Exchange did not persist returned tax on original sale line'; end if;
  v_result:=public.commit_sales_exchange(v_business,v_exchange_key,v_payload);
  if (v_result->>'exchange_id')::uuid<>v_exchange_id then
    raise exception 'Idempotent exchange replay did not return the original exchange';
  end if;
  select count(*) into v_count from public.sales_exchanges where sale_id=v_sale_id;
  if v_count<>1 then raise exception 'Idempotent exchange replay created a duplicate exchange'; end if;
  select quantity into v_qty_a from public.products where id=v_product_a;
  select quantity into v_qty_b from public.products where id=v_product_b;
  if v_qty_a<>4 or v_qty_b<>4 then raise exception 'Idempotent exchange replay changed stock'; end if;
end
$$;

select 'POS return/exchange transaction behavior passed: repeated partial tax reversal, restock, tax-aware due limit, replacement tax, profit and ledger' as result;


-- When the returned value exceeds the replacement value, issue customer store
-- credit for the tax-adjusted difference and reverse pre-tax loyalty correctly.
do $$
declare
  v_business uuid := '10000000-0000-0000-0000-000000000001';
  v_branch uuid := '20000000-0000-0000-0000-000000000001';
  v_product_a uuid := '30000000-0000-0000-0000-000000000001';
  v_product_c uuid := '30000000-0000-0000-0000-000000000005';
  v_customer uuid := '80000000-0000-0000-0000-000000000001';
  v_user uuid := '40000000-0000-0000-0000-000000000001';
  v_sale_key uuid := '50000000-0000-0000-0000-000000000005';
  v_exchange_key uuid := '70000000-0000-0000-0000-000000000003';
  v_sale_id uuid;
  v_item_id uuid;
  v_exchange_id uuid;
  v_credit_id uuid;
  v_payload jsonb;
  v_sale_result jsonb;
  v_result jsonb;
  v_total numeric(14,2);
  v_tax numeric(14,2);
  v_base numeric(14,2);
  v_received numeric(14,2);
  v_due numeric(14,2);
  v_profit numeric(14,2);
  v_points integer;
  v_count integer;
  v_qty numeric(14,3);
begin
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  insert into public.customers(id,business_id,branch_id,name,loyalty_points)
  values(v_customer,v_business,v_branch,'Credit Test Customer',0);
  insert into public.products(id,business_id,branch_id,name,code,sale_price,purchase_price,quantity)
  values(v_product_c,v_business,v_branch,'Lower value replacement','R-003',50,20,5);

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'customer_id',v_customer,
    'items',jsonb_build_array(jsonb_build_object('product_id',v_product_a,'quantity',1)),
    'received',110,
    'payment_allocations',jsonb_build_array(jsonb_build_object('method','cash','amount',110)),
    'cash_received',110
  );
  v_sale_result:=public.commit_pos_sale(v_business,v_sale_key,v_payload);
  v_sale_id:=(v_sale_result->>'sale_id')::uuid;
  select id into v_item_id from public.sale_items where sale_id=v_sale_id;
  select loyalty_points into v_points from public.customers where id=v_customer;
  if v_points<>1 then raise exception 'Customer did not earn pre-tax loyalty points on original sale'; end if;

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'sale_id',v_sale_id,'payment_received',0,
    'payment_method','cash',
    'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id',v_item_id,'quantity',1)),
    'replacement_items',jsonb_build_array(jsonb_build_object('product_id',v_product_c,'quantity',1))
  );
  v_result:=public.commit_sales_exchange(v_business,v_exchange_key,v_payload);
  v_exchange_id:=(v_result->>'exchange_id')::uuid;
  v_credit_id:=(v_result->>'credit_id')::uuid;
  if (v_result->>'replacement_value')::numeric<>55
     or (v_result->>'returned_tax_amount')::numeric<>10
     or (v_result->>'replacement_tax_amount')::numeric<>5
     or (v_result->>'customer_credit')::numeric<>55 then
    raise exception 'Store credit did not use tax-adjusted return and replacement values: %',v_result;
  end if;

  select total,tax_amount,taxable_base,received,remaining,profit
    into v_total,v_tax,v_base,v_received,v_due,v_profit
  from public.sales where id=v_sale_id;
  if v_total<>55 or v_tax<>5 or v_base<>50
     or v_received<>55 or v_due<>0 or v_profit<>30 then
    raise exception 'Credit exchange did not update invoice totals and pre-tax profit correctly';
  end if;
  select loyalty_points into v_points from public.customers where id=v_customer;
  if v_points<>0 then raise exception 'Exchange did not reverse earned pre-tax loyalty points'; end if;

  select id,remaining into v_credit_id,v_total
  from public.customer_store_credits where id=v_credit_id;
  if v_total<>55 then raise exception 'Issued customer credit balance is incorrect'; end if;
  select count(*) into v_count from public.customer_store_credit_transactions
  where credit_id=v_credit_id and transaction_type='issue' and amount=55 and balance_after=55;
  if v_count<>1 then raise exception 'Store credit issue transaction is missing or duplicated'; end if;

  v_result:=public.commit_sales_exchange(v_business,v_exchange_key,v_payload);
  if (v_result->>'exchange_id')::uuid<>v_exchange_id then
    raise exception 'Store-credit exchange replay did not return original exchange';
  end if;
  select count(*) into v_count from public.customer_store_credits where idempotency_key=v_exchange_key;
  if v_count<>1 then raise exception 'Store-credit exchange replay issued duplicate credit'; end if;
  select count(*) into v_count from public.customer_store_credit_transactions
  where idempotency_key=v_exchange_key and transaction_type='issue';
  if v_count<>1 then raise exception 'Store-credit exchange replay duplicated issue event'; end if;

  select quantity into v_qty from public.products where id=v_product_a;
  if v_qty<>4 then raise exception 'Credit exchange did not restock returned product'; end if;
  select quantity into v_qty from public.products where id=v_product_c;
  if v_qty<>4 then raise exception 'Credit exchange did not decrement replacement product'; end if;
end
$$;

select 'POS customer store-credit exchange behavior passed: tax-adjusted credit, loyalty reversal and idempotent replay' as result;


-- Inclusive-tax returns must refund the already-tax-inclusive line total once,
-- while separately reporting/reversing the included tax (never adding it twice).
do $$
declare
  v_business uuid := '10000000-0000-0000-0000-000000000001';
  v_branch uuid := '20000000-0000-0000-0000-000000000001';
  v_product uuid := '30000000-0000-0000-0000-000000000007';
  v_user uuid := '40000000-0000-0000-0000-000000000001';
  v_sale_key uuid := '50000000-0000-0000-0000-000000000006';
  v_return_key uuid := '60000000-0000-0000-0000-000000000003';
  v_sale_id uuid;
  v_item_id uuid;
  v_result jsonb;
  v_payload jsonb;
  v_amount numeric(14,2);
  v_tax numeric(14,2);
  v_refund numeric(14,2);
  v_total numeric(14,2);
  v_base numeric(14,2);
  v_remaining numeric(14,2);
  v_profit numeric(14,2);
begin
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  update public.business_settings
    set pos_tax_enabled=true,pos_tax_rate=10,pos_tax_label='GST',pos_tax_mode='inclusive'
  where business_id=v_business;
  insert into public.products(id,business_id,branch_id,name,code,sale_price,purchase_price,quantity)
  values(v_product,v_business,v_branch,'Inclusive return test item','T-003',100,40,5);

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,
    'items',jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',2)),
    'received',200,
    'payment_allocations',jsonb_build_array(jsonb_build_object('method','cash','amount',200)),
    'cash_received',200
  );
  v_result:=public.commit_pos_sale(v_business,v_sale_key,v_payload);
  v_sale_id:=(v_result->>'sale_id')::uuid;
  if (v_result->>'total')::numeric<>200
     or (v_result->>'taxable_base')::numeric<>181.82
     or (v_result->>'tax_amount')::numeric<>18.18 then
    raise exception 'Inclusive-tax source invoice totals are incorrect: %',v_result;
  end if;
  select id into v_item_id from public.sale_items where sale_id=v_sale_id;

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'sale_id',v_sale_id,'restock',true,'refund_method','cash',
    'items',jsonb_build_array(jsonb_build_object('sale_item_id',v_item_id,'quantity',1))
  );
  v_result:=public.commit_sales_return(v_business,v_return_key,v_payload);
  if (v_result->>'amount')::numeric<>100
     or (v_result->>'tax_amount')::numeric<>9.09
     or (v_result->>'refund_amount')::numeric<>100 then
    raise exception 'Inclusive-tax partial return refunded tax twice or reported incorrect included tax: %',v_result;
  end if;

  select amount,tax_amount,refund_amount
    into v_amount,v_tax,v_refund
  from public.sales_returns where id=(v_result->>'return_id')::uuid;
  if v_amount<>100 or v_tax<>9.09 or v_refund<>100 then
    raise exception 'Inclusive return row did not preserve gross amount and separately disclose included tax';
  end if;
  select total,taxable_base,tax_amount,remaining,profit
    into v_total,v_base,v_tax,v_remaining,v_profit
  from public.sales where id=v_sale_id;
  if v_total<>100 or v_base<>90.91 or v_tax<>9.09
     or v_remaining<>0 or v_profit<>50.91 then
    raise exception 'Inclusive return did not preserve remaining invoice tax/base/profit correctly';
  end if;
end
$$;

select 'Inclusive-tax partial return behavior passed: gross refund, included tax disclosure and net profit' as result;


-- Inclusive-tax exchanges must reverse the returned gross/tax once and retain
-- only the replacement's included tax in the updated invoice.
do $$
declare
  v_business uuid := '10000000-0000-0000-0000-000000000001';
  v_branch uuid := '20000000-0000-0000-0000-000000000001';
  v_product uuid := '30000000-0000-0000-0000-000000000008';
  v_replacement uuid := '30000000-0000-0000-0000-000000000005';
  v_customer uuid := '80000000-0000-0000-0000-000000000001';
  v_user uuid := '40000000-0000-0000-0000-000000000001';
  v_sale_key uuid := '50000000-0000-0000-0000-000000000007';
  v_exchange_key uuid := '70000000-0000-0000-0000-000000000004';
  v_sale_id uuid;
  v_item_id uuid;
  v_result jsonb;
  v_payload jsonb;
  v_total numeric(14,2);
  v_tax numeric(14,2);
  v_base numeric(14,2);
  v_profit numeric(14,2);
  v_credit numeric(14,2);
begin
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  update public.business_settings
    set pos_tax_enabled=true,pos_tax_rate=10,pos_tax_label='GST',pos_tax_mode='inclusive'
  where business_id=v_business;
  insert into public.products(id,business_id,branch_id,name,code,sale_price,purchase_price,quantity)
  values(v_product,v_business,v_branch,'Inclusive exchange test item','T-008',100,40,3);
  
  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'customer_id',v_customer,
    'items',jsonb_build_array(jsonb_build_object('product_id',v_product,'quantity',1)),
    'received',100,
    'payment_allocations',jsonb_build_array(jsonb_build_object('method','cash','amount',100)),
    'cash_received',100
  );
  v_result:=public.commit_pos_sale(v_business,v_sale_key,v_payload);
  v_sale_id:=(v_result->>'sale_id')::uuid;
  select id into v_item_id from public.sale_items where sale_id=v_sale_id;

  v_payload:=jsonb_build_object(
    'branch_id',v_branch,'sale_id',v_sale_id,'payment_received',0,
    'payment_method','cash',
    'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id',v_item_id,'quantity',1)),
    'replacement_items',jsonb_build_array(jsonb_build_object('product_id',v_replacement,'quantity',1))
  );
  v_result:=public.commit_sales_exchange(v_business,v_exchange_key,v_payload);
  if (v_result->>'return_value')::numeric<>100
     or (v_result->>'replacement_value')::numeric<>50
     or (v_result->>'returned_tax_amount')::numeric<>9.09
     or (v_result->>'replacement_tax_amount')::numeric<>4.55
     or (v_result->>'customer_credit')::numeric<>50 then
    raise exception 'Inclusive exchange gross/tax/credit allocation is incorrect: %',v_result;
  end if;

  select total,taxable_base,tax_amount,profit
    into v_total,v_base,v_tax,v_profit
  from public.sales where id=v_sale_id;
  if v_total<>50 or v_base<>45.45 or v_tax<>4.55 or v_profit<>25.45 then
    raise exception 'Inclusive exchange did not preserve replacement-only tax and pre-tax profit';
  end if;
  select remaining into v_credit
  from public.customer_store_credits where id=(v_result->>'credit_id')::uuid;
  if v_credit<>50 then
    raise exception 'Inclusive exchange store credit balance does not equal gross tax-inclusive difference';
  end if;
end
$$;

select 'Inclusive-tax exchange behavior passed: gross return, included-tax reversal, replacement tax, profit and customer credit' as result;
