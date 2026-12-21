-- PostgreSQL integration tests for atomic sales returns, refund payouts and exchanges.
-- Run only after sales_returns_exchanges_postgres_fixture.sql and migrations 009/010/011/001/002/022.

insert into public.businesses(id)
values
 ('10000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000002');

insert into public.branches(id,business_id,name,is_active)
values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Main',true),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Other Business Branch',true);

insert into public.test_branch_permissions(business_id,branch_id,user_id,can_create)
values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001',true),
 -- Deliberately malformed fixture membership: helper must still reject a branch
 -- whose actual owner business differs from the requested business.
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001',true);

insert into public.customers(id,business_id,branch_id,name,phone,membership,loyalty_points)
values ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Test Customer','03000000000','Basic',10);

insert into public.products(id,business_id,branch_id,name,code,sale_price,purchase_price,quantity,is_active)
values
 ('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Returned Item','RET-1',50,25,8,true),
 ('50000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Replacement Item','REP-1',60,30,10,true),
 ('50000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Credit Replacement','REP-2',40,20,10,true),
 ('50000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Out of Stock','REP-0',50,20,0,true);

insert into public.sales(
 id,business_id,branch_id,customer_id,invoice_number,customer_name,
 subtotal,discount,total,received,remaining,change_amount,cost,profit,loyalty_points_earned
) values
 ('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','INV-RET-DUE','Test Customer',100,0,100,40,60,0,50,50,1),
 ('60000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','INV-RET-REFUND','Test Customer',100,0,100,100,0,0,50,50,1),
 ('60000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','INV-EX-PAY','Test Customer',100,0,100,100,0,0,50,50,1),
 ('60000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','INV-EX-CREDIT','Test Customer',100,0,100,100,0,0,50,50,1),
 ('60000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','INV-EX-ROLLBACK','Test Customer',100,0,100,100,0,0,50,50,1),
 ('60000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','INV-CREDIT-REDEEM','Test Customer',100,0,100,30,70,0,50,50,1);

insert into public.sale_items(
 id,business_id,sale_id,product_id,product_name,product_code,quantity,
 unit_price,purchase_price,discount,line_total,line_cost,line_profit
) values
 ('70000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','Returned Item','RET-1',2,50,25,0,100,50,50),
 ('70000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001','Returned Item','RET-1',2,50,25,0,100,50,50),
 ('70000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000001','Returned Item','RET-1',2,50,25,0,100,50,50),
 ('70000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000001','Returned Item','RET-1',2,50,25,0,100,50,50),
 ('70000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000005','50000000-0000-4000-8000-000000000001','Returned Item','RET-1',2,50,25,0,100,50,50);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);

do $test$
declare
  v_result jsonb;
  v_replay jsonb;
  v_return_id uuid;
  v_stock numeric;
  v_returned numeric;
  v_total numeric;
  v_received numeric;
  v_remaining numeric;
  v_count integer;
  v_failed boolean;
  v_before_stock numeric;
  v_credit_id uuid;
  v_credit_status text;
begin
  -- Partial return first applies against the unpaid invoice due; it does not create a refund.
  v_result := public.commit_sales_return(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'sale_id','60000000-0000-4000-8000-000000000001',
      'refund_method','cash','restock',true,
      'items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000001','quantity',1))
    )
  );
  if (v_result->>'amount')::numeric<>50 or (v_result->>'applied_to_due')::numeric<>50
     or (v_result->>'refund_amount')::numeric<>0 then
    raise exception 'Partial return did not apply correctly to invoice due: %',v_result;
  end if;
  select quantity into v_stock from public.products where id='50000000-0000-4000-8000-000000000001';
  select returned_quantity into v_returned from public.sale_items where id='70000000-0000-4000-8000-000000000001';
  select total,received,remaining into v_total,v_received,v_remaining from public.sales where id='60000000-0000-4000-8000-000000000001';
  if v_stock<>9 or v_returned<>1 or v_total<>50 or v_received<>40 or v_remaining<>10 then
    raise exception 'Partial return stock or invoice balance is incorrect';
  end if;

  v_replay := public.commit_sales_return(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'sale_id','60000000-0000-4000-8000-000000000001',
      'refund_method','cash','restock',true,
      'items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000001','quantity',1))
    )
  );
  if v_replay->>'return_id'<>v_result->>'return_id' then
    raise exception 'Return idempotent replay created a different return';
  end if;
  select count(*) into v_count from public.sales_returns where sale_id='60000000-0000-4000-8000-000000000001';
  if v_count<>1 then raise exception 'Return replay created duplicate return rows'; end if;

  -- A second return cannot exceed the remaining unreturned invoice-line quantity.
  v_failed:=false;
  begin
    perform public.commit_sales_return(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000002',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'sale_id','60000000-0000-4000-8000-000000000001',
        'items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000001','quantity',2))
      )
    );
  exception when others then
    if position('Return quantity exceeds invoice line remaining quantity' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Over-return was unexpectedly accepted'; end if;
  select count(*) into v_count from public.sales_returns where sale_id='60000000-0000-4000-8000-000000000001';
  if v_count<>1 then raise exception 'Rejected over-return left an extra return row'; end if;

  -- Fully paid invoice return creates a pending refund; payout is separately posted once.
  v_result := public.commit_sales_return(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000003',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'sale_id','60000000-0000-4000-8000-000000000002',
      'refund_method','cash','restock',true,
      'items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000002','quantity',1))
    )
  );
  if (v_result->>'refund_amount')::numeric<>50 or v_result->>'refund_status'<>'pending_manual_refund' then
    raise exception 'Refund return did not enter pending state: %',v_result;
  end if;
  v_return_id := (v_result->>'return_id')::uuid;

  v_result := public.confirm_sales_return_refund(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000004',
    jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','return_id',v_return_id)
  );
  if v_result->>'replayed'<>'false' or (v_result->>'refund_amount')::numeric<>50 then
    raise exception 'Refund payout confirmation failed: %',v_result;
  end if;
  v_replay := public.confirm_sales_return_refund(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000004',
    jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','return_id',v_return_id)
  );
  if v_replay->>'replayed'<>'true' then raise exception 'Refund payout replay was not marked as replay'; end if;
  select count(*) into v_count from public.cash_ledger_entries
  where source_table='sales_returns' and source_id=v_return_id and entry_type='customer_refund' and direction='out';
  if v_count<>1 then raise exception 'Refund replay created duplicate cash ledger entries'; end if;

  update public.sales_returns set refund_method='bank' where id=v_return_id;
  v_failed:=false;
  begin
    perform public.confirm_sales_return_refund(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000004',
      jsonb_build_object('branch_id','20000000-0000-4000-8000-000000000001','return_id',v_return_id)
    );
  exception when others then
    if position('mismatched refund entry' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Mismatched refund replay was unexpectedly accepted'; end if;

  -- Exchange with additional payment restores returned stock, consumes replacement stock,
  -- updates the invoice and writes one payment/ledger pair.
  select quantity into v_before_stock from public.products where id='50000000-0000-4000-8000-000000000001';
  v_result := public.commit_sales_exchange(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000005',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'sale_id','60000000-0000-4000-8000-000000000003',
      'payment_received',10,'payment_method','cash',
      'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000003','quantity',1)),
      'replacement_items',jsonb_build_array(jsonb_build_object('product_id','50000000-0000-4000-8000-000000000002','quantity',1))
    )
  );
  if (v_result->>'return_value')::numeric<>50 or (v_result->>'replacement_value')::numeric<>60
     or (v_result->>'payment_received')::numeric<>10 or (v_result->>'customer_credit')::numeric<>0 then
    raise exception 'Exchange amount calculation is incorrect: %',v_result;
  end if;
  select quantity into v_stock from public.products where id='50000000-0000-4000-8000-000000000001';
  if v_stock<>v_before_stock+1 then raise exception 'Exchange did not restore returned stock'; end if;
  select quantity into v_stock from public.products where id='50000000-0000-4000-8000-000000000002';
  if v_stock<>9 then raise exception 'Exchange did not consume replacement stock'; end if;
  select total,received,remaining into v_total,v_received,v_remaining from public.sales where id='60000000-0000-4000-8000-000000000003';
  if v_total<>110 or v_received<>110 or v_remaining<>0 then
    raise exception 'Exchange invoice balance was not updated correctly';
  end if;
  select count(*) into v_count from public.sale_payments where idempotency_key='80000000-0000-4000-8000-000000000005';
  if v_count<>1 then raise exception 'Exchange payment row missing or duplicated'; end if;
  select count(*) into v_count from public.cash_ledger_entries where idempotency_key='80000000-0000-4000-8000-000000000005';
  if v_count<>1 then raise exception 'Exchange cash ledger row missing or duplicated'; end if;

  v_replay := public.commit_sales_exchange(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000005',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'sale_id','60000000-0000-4000-8000-000000000003',
      'payment_received',10,'payment_method','cash',
      'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000003','quantity',1)),
      'replacement_items',jsonb_build_array(jsonb_build_object('product_id','50000000-0000-4000-8000-000000000002','quantity',1))
    )
  );
  if v_replay->>'exchange_id'<>v_result->>'exchange_id' then raise exception 'Exchange replay created a different exchange'; end if;
  select count(*) into v_count from public.sales_exchanges where sale_id='60000000-0000-4000-8000-000000000003';
  if v_count<>1 then raise exception 'Exchange replay created duplicate exchange rows'; end if;

  -- Excess returned value is recorded as customer store credit, not as a cash receipt.
  v_result := public.commit_sales_exchange(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000006',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'sale_id','60000000-0000-4000-8000-000000000004',
      'payment_received',0,'payment_method','cash',
      'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000004','quantity',1)),
      'replacement_items',jsonb_build_array(jsonb_build_object('product_id','50000000-0000-4000-8000-000000000003','quantity',1))
    )
  );
  if (v_result->>'customer_credit')::numeric<>10 or (v_result->>'payment_received')::numeric<>0 then
    raise exception 'Exchange excess value was not converted to customer credit: %',v_result;
  end if;
  select count(*) into v_count from public.customer_store_credits
  where idempotency_key='80000000-0000-4000-8000-000000000006' and original_amount=10 and remaining=10;
  if v_count<>1 then raise exception 'Exchange customer credit row missing or duplicated'; end if;
  select count(*) into v_count from public.customer_store_credit_transactions
  where idempotency_key='80000000-0000-4000-8000-000000000006' and transaction_type='issue' and amount=10;
  if v_count<>1 then raise exception 'Exchange store credit audit row missing or duplicated'; end if;
  select count(*) into v_count from public.cash_ledger_entries where idempotency_key='80000000-0000-4000-8000-000000000006';
  if v_count<>0 then raise exception 'Store credit exchange incorrectly created a cash ledger receipt'; end if;

  -- Failed replacement stock validation rolls back returned stock, sale-line changes and exchange rows.
  select quantity into v_before_stock from public.products where id='50000000-0000-4000-8000-000000000001';
  v_failed:=false;
  begin
    perform public.commit_sales_exchange(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000007',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'sale_id','60000000-0000-4000-8000-000000000005',
        'payment_received',0,'payment_method','cash',
        'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000005','quantity',1)),
        'replacement_items',jsonb_build_array(jsonb_build_object('product_id','50000000-0000-4000-8000-000000000004','quantity',1))
      )
    );
  exception when others then
    if position('Insufficient replacement stock' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Exchange with insufficient replacement stock was accepted'; end if;
  select quantity into v_stock from public.products where id='50000000-0000-4000-8000-000000000001';
  if v_stock<>v_before_stock then raise exception 'Failed exchange did not roll back returned stock'; end if;
  select returned_quantity into v_returned from public.sale_items where id='70000000-0000-4000-8000-000000000005';
  if v_returned<>0 then raise exception 'Failed exchange changed returned quantity'; end if;
  select count(*) into v_count from public.sales_exchanges where idempotency_key='80000000-0000-4000-8000-000000000007';
  if v_count<>0 then raise exception 'Failed exchange left a header row'; end if;
  select count(*) into v_count from public.business_transaction_requests
  where operation='sales_exchange' and idempotency_key='80000000-0000-4000-8000-000000000007';
  if v_count<>0 then raise exception 'Failed exchange left an idempotency request row'; end if;

  -- An inactive branch must not authorize a return even if its permission row remains active.
  update public.branches set is_active=false where id='20000000-0000-4000-8000-000000000001';
  v_failed:=false;
  begin
    perform public.commit_sales_return(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000008',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'sale_id','60000000-0000-4000-8000-000000000005',
        'items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000005','quantity',1))
      )
    );
  exception when others then
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Inactive branch return was unexpectedly accepted'; end if;
  update public.branches set is_active=true where id='20000000-0000-4000-8000-000000000001';

  -- A branch ID from another business is rejected even if a malformed permission row exists.
  v_failed:=false;
  begin
    perform public.commit_sales_return(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000009',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000002',
        'sale_id','60000000-0000-4000-8000-000000000005',
        'items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000005','quantity',1))
      )
    );
  exception when others then
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Cross-business branch return was unexpectedly accepted'; end if;

  v_failed:=false;
  begin
    perform public.commit_sales_exchange(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000010',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000002',
        'sale_id','60000000-0000-4000-8000-000000000005',
        'payment_received',0,'payment_method','cash',
        'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000005','quantity',1)),
        'replacement_items',jsonb_build_array(jsonb_build_object('product_id','50000000-0000-4000-8000-000000000002','quantity',1))
      )
    );
  exception when others then
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Cross-business branch exchange was unexpectedly accepted'; end if;

  -- The correct branch without the action grant cannot create a return or exchange.
  update public.test_branch_permissions set can_create=false
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001';
  v_failed:=false;
  begin
    perform public.commit_sales_return(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000011',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'sale_id','60000000-0000-4000-8000-000000000005',
        'items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000005','quantity',1))
      )
    );
  exception when others then
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Return without create permission was unexpectedly accepted'; end if;

  v_failed:=false;
  begin
    perform public.commit_sales_exchange(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000012',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'sale_id','60000000-0000-4000-8000-000000000005',
        'payment_received',0,'payment_method','cash',
        'returned_items',jsonb_build_array(jsonb_build_object('sale_item_id','70000000-0000-4000-8000-000000000005','quantity',1)),
        'replacement_items',jsonb_build_array(jsonb_build_object('product_id','50000000-0000-4000-8000-000000000002','quantity',1))
      )
    );
  exception when others then
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Exchange without create permission was unexpectedly accepted'; end if;
  update public.test_branch_permissions set can_create=true
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001';

  -- Optional references are generated deterministically so an issue retry with
  -- the same idempotency key and payload replays the original credit.
  v_result := public.issue_customer_store_credit(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000013',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'customer_id','30000000-0000-4000-8000-000000000001',
      'amount',30,'note','Goodwill credit'
    )
  );
  v_credit_id := (v_result->>'credit_id')::uuid;
  if v_result->>'success'<>'true' or v_credit_id is null then
    raise exception 'Store credit issue failed: %',v_result;
  end if;
  v_replay := public.issue_customer_store_credit(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000013',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'customer_id','30000000-0000-4000-8000-000000000001',
      'amount',30,'note','Goodwill credit'
    )
  );
  if v_replay->>'credit_id'<>v_result->>'credit_id' or v_replay->>'replayed'<>'true' then
    raise exception 'Optional-reference credit issue retry did not replay: %',v_replay;
  end if;
  select count(*) into v_count from public.customer_store_credits
  where id=v_credit_id and reference='SC-'||upper(substr(replace('80000000-0000-4000-8000-000000000013','-',''),1,10));
  if v_count<>1 then raise exception 'Generated store-credit reference is not deterministic'; end if;

  v_failed:=false;
  begin
    perform public.issue_customer_store_credit(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000013',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'customer_id','30000000-0000-4000-8000-000000000001',
        'amount',30,'note','Different note'
      )
    );
  exception when others then
    if position('different credit issue' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Store credit issue key accepted a different payload'; end if;

  -- Redemption updates credit balance and invoice due together; replay cannot
  -- change the branch or note, and over-redemption is rejected.
  v_result := public.redeem_customer_store_credit(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000014',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'customer_id','30000000-0000-4000-8000-000000000001',
      'credit_id',v_credit_id,
      'sale_id','60000000-0000-4000-8000-000000000006',
      'amount',20,'note','Apply to invoice'
    )
  );
  if (v_result->>'remaining_credit')::numeric<>10
     or (v_result->>'received')::numeric<>50
     or (v_result->>'remaining_due')::numeric<>50
     or v_result->>'replayed'<>'false' then
    raise exception 'Store credit redemption failed: %',v_result;
  end if;
  v_replay := public.redeem_customer_store_credit(
    '10000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000014',
    jsonb_build_object(
      'branch_id','20000000-0000-4000-8000-000000000001',
      'customer_id','30000000-0000-4000-8000-000000000001',
      'credit_id',v_credit_id,
      'sale_id','60000000-0000-4000-8000-000000000006',
      'amount',20,'note','Apply to invoice'
    )
  );
  if v_replay->>'replayed'<>'true' then raise exception 'Store credit redemption replay was not marked as replay'; end if;

  v_failed:=false;
  begin
    perform public.redeem_customer_store_credit(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000014',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'customer_id','30000000-0000-4000-8000-000000000001',
        'credit_id',v_credit_id,
        'sale_id','60000000-0000-4000-8000-000000000006',
        'amount',20,'note','Changed note'
      )
    );
  exception when others then
    if position('different credit redemption' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Redemption key accepted a changed note'; end if;

  v_failed:=false;
  begin
    perform public.redeem_customer_store_credit(
      '10000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000015',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'customer_id','30000000-0000-4000-8000-000000000001',
        'credit_id',v_credit_id,
        'sale_id','60000000-0000-4000-8000-000000000006',
        'amount',20,'note','Over redeem'
      )
    );
  exception when others then
    if position('Redemption exceeds available credit' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Store credit over-redemption was accepted'; end if;
  select count(*) into v_count from public.customer_store_credit_transactions
  where credit_id=v_credit_id and transaction_type='redeem';
  if v_count<>1 then raise exception 'Store credit replay/over-redemption changed transaction count'; end if;
  select remaining,status into v_stock, v_credit_status from public.customer_store_credits where id=v_credit_id;
  if v_stock<>10 or v_credit_status<>'partially_used' then raise exception 'Store credit balance/status is incorrect'; end if;
  select received,remaining into v_received,v_remaining from public.sales where id='60000000-0000-4000-8000-000000000006';
  if v_received<>50 or v_remaining<>50 then raise exception 'Store credit redemption did not update invoice balance'; end if;
  select count(*) into v_count from public.cash_ledger_entries
  where idempotency_key in (
    '80000000-0000-4000-8000-000000000013',
    '80000000-0000-4000-8000-000000000014',
    '80000000-0000-4000-8000-000000000015'
  );
  if v_count<>0 then raise exception 'Store credit issue/redemption incorrectly created cash ledger entries'; end if;
end;
$test$;

select 'Sales returns, refunds and exchanges PostgreSQL integration checks passed' as result;
