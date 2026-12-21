-- Run after transactions_postgres_fixture.sql and the selected transaction migrations.
-- This file only inserts synthetic data into a disposable PostgreSQL service.

insert into public.businesses(id)
values
 ('10000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000002');

insert into auth.users(id)
values ('40000000-0000-4000-8000-000000000001');

insert into public.test_business_admins(business_id,user_id)
values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');

insert into public.branches(id,business_id,name,is_active)
values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Test branch',true),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Other business branch',true);

insert into public.test_branch_permissions(business_id,branch_id,user_id,can_create)
values ('10000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        '40000000-0000-4000-8000-000000000001',true);

insert into public.customers(id,business_id,branch_id,name,phone)
values ('60000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001','Test Customer','03000000001');

insert into public.suppliers(id,business_id,branch_id,name,phone,address)
values ('70000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001','Test Supplier','03000000002','Test address');

insert into public.products(id,business_id,branch_id,name,code,sale_price,purchase_price,quantity)
values
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Test Lotion','ITEM-001',100,60,5),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Test Cream','ITEM-002',50,20,3),
 ('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Test Soap','ITEM-003',20,10,0);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);

do $test$
declare
  v_business uuid := '10000000-0000-4000-8000-000000000001';
  v_branch uuid := '20000000-0000-4000-8000-000000000001';
  v_user uuid := '40000000-0000-4000-8000-000000000001';
  v_pos_key uuid := '50000000-0000-4000-8000-000000000001';
  v_duplicate_key uuid := '50000000-0000-4000-8000-000000000002';
  v_purchase_key uuid := '50000000-0000-4000-8000-000000000003';
  v_failed_purchase_key uuid := '50000000-0000-4000-8000-000000000004';
  v_payload jsonb;
  v_changed_payload jsonb;
  v_result jsonb;
  v_sale_id uuid;
  v_purchase_id uuid;
  v_payment_event_id uuid;
  v_quantity numeric;
  v_count integer;
  v_expense_key uuid := '50000000-0000-4000-8000-000000000017';
  v_expense_missing_key uuid := '50000000-0000-4000-8000-000000000018';
  v_expense_id uuid;
  v_expense_ledger_id uuid;
  v_expense_result jsonb;
  v_expense_replay jsonb;
  v_expense_failed boolean;
  v_voucher_key uuid := '50000000-0000-4000-8000-000000000013';
  v_voucher_second_key uuid := '50000000-0000-4000-8000-000000000014';
  v_voucher_expired_key uuid := '50000000-0000-4000-8000-000000000015';
  v_voucher_result jsonb;
  v_voucher_replay jsonb;
  v_voucher_sale_id uuid;
  v_voucher_stock_before numeric;
  v_points_before integer;
  v_voucher_failed boolean;
begin
  -- POS: totals, discount, change, profit, stock, payment and cash ledger.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'customer_id','60000000-0000-4000-8000-000000000001',
    'invoice_number','TEST-POS-001',
    'discount',10,
    'received',250,
    'payment_method','cash',
    'items',jsonb_build_array(
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',2),
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000002','quantity',1)
    )
  );

  v_result := public.commit_pos_sale(v_business,v_pos_key,v_payload);
  if v_result->>'success' <> 'true'
     or (v_result->>'subtotal')::numeric <> 250
     or (v_result->>'discount')::numeric <> 10
     or (v_result->>'total')::numeric <> 240
     or (v_result->>'received')::numeric <> 240
     or (v_result->>'change_amount')::numeric <> 10
     or (v_result->>'remaining')::numeric <> 0
     or (v_result->>'profit')::numeric <> 100 then
    raise exception 'POS result totals/payment/change/profit mismatch: %',v_result;
  end if;
  v_sale_id := (v_result->>'sale_id')::uuid;

  select quantity into v_quantity from public.products
  where id='30000000-0000-4000-8000-000000000001';
  if v_quantity <> 3 then raise exception 'POS did not deduct first product stock correctly: %',v_quantity; end if;
  select quantity into v_quantity from public.products
  where id='30000000-0000-4000-8000-000000000002';
  if v_quantity <> 2 then raise exception 'POS did not deduct second product stock correctly: %',v_quantity; end if;

  if (select count(*) from public.sale_items where sale_id=v_sale_id) <> 2 then
    raise exception 'POS did not persist both sale item rows';
  end if;
  if (select count(*) from public.sale_payments where sale_id=v_sale_id and amount=240 and idempotency_key=v_pos_key) <> 1 then
    raise exception 'POS receipt payment row is missing or incorrect';
  end if;
  if (select count(*) from public.cash_ledger_entries
      where source_table='sales' and source_id=v_sale_id
        and entry_type='sale_receipt' and direction='in'
        and amount=240 and idempotency_key=v_pos_key
        and source_event_id=(select id from public.sale_payments where sale_id=v_sale_id)) <> 1 then
    raise exception 'POS receipt cash ledger is not linked to its payment event';
  end if;

  -- An exact retry returns the original sale and does not deduct stock twice.
  v_result := public.commit_pos_sale(v_business,v_pos_key,v_payload);
  if v_result->>'sale_id' <> v_sale_id::text then
    raise exception 'POS idempotent retry did not return the original sale';
  end if;
  select quantity into v_quantity from public.products
  where id='30000000-0000-4000-8000-000000000001';
  if v_quantity <> 3 then raise exception 'POS retry deducted stock twice'; end if;
  if (select count(*) from public.sales where business_id=v_business) <> 1 then
    raise exception 'POS retry created a duplicate sale';
  end if;

  -- Reusing the same key with a different request must be rejected.
  v_changed_payload := v_payload || jsonb_build_object('notes','changed request');
  begin
    perform public.commit_pos_sale(v_business,v_pos_key,v_changed_payload);
    raise exception 'POS idempotency key accepted a different payload';
  exception when others then
    if sqlerrm = 'POS idempotency key accepted a different payload' then raise; end if;
    if position('different request' in sqlerrm)=0 then raise; end if;
  end;

  -- Removing the ledger evidence in this disposable DB must make a retry fail closed.
  delete from public.cash_ledger_entries
  where source_table='sales' and source_id=v_sale_id;
  begin
    perform public.commit_pos_sale(v_business,v_pos_key,v_payload);
    raise exception 'POS retry acknowledged a missing cash ledger entry';
  exception when others then
    if sqlerrm = 'POS retry acknowledged a missing cash ledger entry' then raise; end if;
    if position('missing matching cash ledger evidence' in sqlerrm)=0 then raise; end if;
  end;

  -- Duplicate product rows must be aggregated before stock sufficiency is accepted.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,'invoice_number','TEST-POS-DUPLICATE',
    'discount',0,'received',0,'items',jsonb_build_array(
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',2),
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',2)
    )
  );
  begin
    perform public.commit_pos_sale(v_business,v_duplicate_key,v_payload);
    raise exception 'POS accepted combined cart quantity greater than available stock';
  exception when others then
    if sqlerrm = 'POS accepted combined cart quantity greater than available stock' then raise; end if;
    if position('Insufficient combined cart quantity' in sqlerrm)=0 then raise; end if;
  end;
  select quantity into v_quantity from public.products
  where id='30000000-0000-4000-8000-000000000001';
  if v_quantity <> 3 then raise exception 'Rejected duplicate cart changed stock'; end if;
  if exists(select 1 from public.sales where invoice_number='TEST-POS-DUPLICATE') then
    raise exception 'Rejected duplicate cart left a partial sale';
  end if;

  -- Purchase: inventory increase, supplier allocation and cash outflow are atomic.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'supplier_id','70000000-0000-4000-8000-000000000001',
    'invoice_number','TEST-PURCHASE-001',
    'purchase_date','2026-12-21',
    'paid',30,
    'payment_method','cash',
    'items',jsonb_build_array(
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000002','quantity',2,'purchase_price',40)
    )
  );

  v_result := public.commit_purchase(v_business,v_purchase_key,v_payload);
  if v_result->>'success' <> 'true'
     or (v_result->>'total')::numeric <> 80
     or (v_result->>'paid')::numeric <> 30
     or (v_result->>'remaining')::numeric <> 50 then
    raise exception 'Purchase result total/payment/balance mismatch: %',v_result;
  end if;
  v_purchase_id := (v_result->>'purchase_id')::uuid;

  select quantity into v_quantity from public.products
  where id='30000000-0000-4000-8000-000000000002';
  if v_quantity <> 4 then raise exception 'Purchase did not increase stock correctly: %',v_quantity; end if;
  if (select count(*) from public.purchase_items where purchase_id=v_purchase_id) <> 1 then
    raise exception 'Purchase item detail was not persisted';
  end if;

  select id into v_payment_event_id from public.supplier_payment_events
  where business_id=v_business and idempotency_key=v_purchase_key;
  if v_payment_event_id is null then raise exception 'Initial supplier payment event missing'; end if;
  if (select count(*) from public.supplier_payment_allocations
      where payment_event_id=v_payment_event_id and purchase_id=v_purchase_id and amount=30) <> 1 then
    raise exception 'Initial supplier payment allocation missing';
  end if;
  if (select count(*) from public.cash_ledger_entries
      where business_id=v_business and idempotency_key=v_purchase_key
        and source_table='purchases' and source_id=v_purchase_id
        and source_event_id=v_payment_event_id
        and entry_type='purchase_payment' and direction='out' and amount=30) <> 1 then
    raise exception 'Initial purchase cash ledger evidence missing or mismatched';
  end if;

  -- Exact purchase retry must not create a second purchase or increase stock twice.
  v_result := public.commit_purchase(v_business,v_purchase_key,v_payload);
  if v_result->>'purchase_id' <> v_purchase_id::text then
    raise exception 'Purchase retry did not return original purchase';
  end if;
  select quantity into v_quantity from public.products
  where id='30000000-0000-4000-8000-000000000002';
  if v_quantity <> 4 then raise exception 'Purchase retry increased stock twice'; end if;
  if (select count(*) from public.purchases where business_id=v_business) <> 1 then
    raise exception 'Purchase retry created duplicate purchase';
  end if;

  -- Customer profile create, exact retry, changed-payload rejection and duplicate-phone protection.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'name','Cloud Test Customer',
    'phone','03000000999',
    'address','Test customer address',
    'membership','Gold',
    'notes','Created by disposable PostgreSQL test'
  );
  v_result := public.commit_customer_profile(
    v_business,'50000000-0000-4000-8000-000000000007',v_payload
  );
  if v_result->>'success'<>'true' or v_result->>'replayed'<>'false' then
    raise exception 'Customer profile create failed: %',v_result;
  end if;
  v_sale_id := (v_result->>'customer_id')::uuid;
  v_result := public.commit_customer_profile(
    v_business,'50000000-0000-4000-8000-000000000007',v_payload
  );
  if v_result->>'customer_id'<>v_sale_id::text or v_result->>'replayed'<>'true' then
    raise exception 'Customer profile retry did not return original customer';
  end if;
  if (select count(*) from public.customers where business_id=v_business and phone='03000000999')<>1 then
    raise exception 'Customer profile retry created a duplicate customer';
  end if;

  begin
    perform public.commit_customer_profile(
      v_business,'50000000-0000-4000-8000-000000000007',
      v_payload || jsonb_build_object('name','Different Customer')
    );
    raise exception 'Customer profile idempotency accepted a changed payload';
  exception when others then
    if sqlerrm='Customer profile idempotency accepted a changed payload' then raise; end if;
    if position('different customer profile' in lower(sqlerrm))=0 then raise; end if;
  end;

  begin
    perform public.commit_customer_profile(
      v_business,'50000000-0000-4000-8000-000000000008',
      v_payload || jsonb_build_object('name','Duplicate Phone Customer')
    );
    raise exception 'Customer profile accepted duplicate phone number';
  exception when others then
    if sqlerrm='Customer profile accepted duplicate phone number' then raise; end if;
    if position('already registered' in lower(sqlerrm))=0 then raise; end if;
  end;

  -- Supplier payment: FIFO allocation, purchase balance update, ledger link and retry evidence.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'supplier_id','70000000-0000-4000-8000-000000000001',
    'amount',40,
    'payment_method','cash',
    'payment_date','2026-12-21',
    'reference','TEST-SUPPLIER-PAYMENT'
  );
  v_result := public.commit_supplier_payment(
    v_business,'50000000-0000-4000-8000-000000000009',v_payload
  );
  if v_result->>'success'<>'true' or (v_result->>'amount')::numeric<>40 then
    raise exception 'Supplier payment posting failed: %',v_result;
  end if;
  v_payment_event_id := (v_result->>'payment_event_id')::uuid;
  if (select count(*) from public.supplier_payment_allocations
      where payment_event_id=v_payment_event_id and purchase_id=v_purchase_id and amount=40)<>1 then
    raise exception 'Supplier payment FIFO allocation missing';
  end if;
  if (select paid from public.purchases where id=v_purchase_id)<>70
     or (select remaining from public.purchases where id=v_purchase_id)<>10 then
    raise exception 'Supplier payment did not update purchase paid/remaining amounts';
  end if;
  if (select count(*) from public.cash_ledger_entries
      where source_table='supplier_payment_events' and source_id=v_payment_event_id
        and source_event_id=v_payment_event_id and entry_type='supplier_payment'
        and direction='out' and amount=40 and idempotency_key='50000000-0000-4000-8000-000000000009')<>1 then
    raise exception 'Supplier payment cash ledger evidence missing';
  end if;

  v_result := public.commit_supplier_payment(
    v_business,'50000000-0000-4000-8000-000000000009',v_payload
  );
  if v_result->>'payment_event_id'<>v_payment_event_id::text or v_result->>'replayed'<>'true' then
    raise exception 'Supplier payment retry did not return original payment';
  end if;
  if (select paid from public.purchases where id=v_purchase_id)<>70 then
    raise exception 'Supplier payment retry allocated the same amount twice';
  end if;

  begin
    perform public.commit_supplier_payment(
      v_business,'50000000-0000-4000-8000-000000000009',
      v_payload || jsonb_build_object('amount',35)
    );
    raise exception 'Supplier payment idempotency accepted a changed amount';
  exception when others then
    if sqlerrm='Supplier payment idempotency accepted a changed amount' then raise; end if;
    if position('different payment' in lower(sqlerrm))=0
       and position('cash ledger entry' in lower(sqlerrm))=0 then raise; end if;
  end;

  delete from public.cash_ledger_entries
  where source_table='supplier_payment_events' and source_id=v_payment_event_id;
  begin
    perform public.commit_supplier_payment(
      v_business,'50000000-0000-4000-8000-000000000009',v_payload
    );
    raise exception 'Supplier payment retry accepted missing ledger evidence';
  exception when others then
    if sqlerrm='Supplier payment retry accepted missing ledger evidence' then raise; end if;
    if position('cash ledger entry' in lower(sqlerrm))=0 then raise; end if;
  end;

  -- Customer invoice collection: outstanding balance, cash receipt, exact retry and evidence guard.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'invoice_number','TEST-CUSTOMER-DUE',
    'discount',0,
    'received',0,
    'payment_method','cash',
    'items',jsonb_build_array(
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',1)
    )
  );
  v_result := public.commit_pos_sale(
    v_business,'50000000-0000-4000-8000-000000000011',v_payload
  );
  v_sale_id := (v_result->>'sale_id')::uuid;
  if (v_result->>'total')::numeric<>100 or (v_result->>'remaining')::numeric<>100 then
    raise exception 'Customer credit invoice was not created with expected balance: %',v_result;
  end if;

  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'sale_id',v_sale_id,
    'amount',40,
    'payment_method','jazzcash',
    'reference','TEST-CUSTOMER-RECEIPT',
    'note','Partial invoice collection'
  );
  v_result := public.commit_customer_payment(
    v_business,'50000000-0000-4000-8000-000000000012',v_payload
  );
  if v_result->>'success'<>'true'
     or (v_result->>'amount')::numeric<>40
     or (v_result->>'received')::numeric<>40
     or (v_result->>'remaining')::numeric<>60 then
    raise exception 'Customer invoice payment result incorrect: %',v_result;
  end if;
  v_payment_event_id := (v_result->>'payment_id')::uuid;
  if (select received from public.sales where id=v_sale_id)<>40
     or (select remaining from public.sales where id=v_sale_id)<>60 then
    raise exception 'Customer payment did not update invoice balance';
  end if;
  if (select count(*) from public.cash_ledger_entries
      where source_table='sales' and source_id=v_sale_id
        and source_event_id=v_payment_event_id
        and entry_type='customer_collection' and direction='in'
        and amount=40 and payment_method='jazzcash'
        and idempotency_key='50000000-0000-4000-8000-000000000012')<>1 then
    raise exception 'Customer payment cash ledger entry missing or mismatched';
  end if;

  v_result := public.commit_customer_payment(
    v_business,'50000000-0000-4000-8000-000000000012',v_payload
  );
  if v_result->>'payment_id'<>v_payment_event_id::text or v_result->>'replayed'<>'true' then
    raise exception 'Customer payment retry did not return original receipt';
  end if;
  if (select received from public.sales where id=v_sale_id)<>40 then
    raise exception 'Customer payment retry increased received balance twice';
  end if;

  begin
    perform public.commit_customer_payment(
      v_business,'50000000-0000-4000-8000-000000000012',
      v_payload || jsonb_build_object('amount',35)
    );
    raise exception 'Customer payment idempotency accepted changed amount';
  exception when others then
    if sqlerrm='Customer payment idempotency accepted changed amount' then raise; end if;
    if position('different customer payment' in lower(sqlerrm))=0 then raise; end if;
  end;

  delete from public.cash_ledger_entries
  where source_table='sales' and source_id=v_sale_id
    and source_event_id=v_payment_event_id;
  begin
    perform public.commit_customer_payment(
      v_business,'50000000-0000-4000-8000-000000000012',v_payload
    );
    raise exception 'Customer payment retry accepted missing ledger evidence';
  exception when others then
    if sqlerrm='Customer payment retry accepted missing ledger evidence' then raise; end if;
    if position('missing its matching cash ledger entry' in lower(sqlerrm))=0 then raise; end if;
  end;

  -- Purchase request with an invalid price must roll back without partial records.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'supplier_id','70000000-0000-4000-8000-000000000001',
    'invoice_number','TEST-PURCHASE-INVALID',
    'paid',0,
    'items',jsonb_build_array(
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000003','quantity',1,'purchase_price',-1)
    )
  );
  begin
    perform public.commit_purchase(v_business,v_failed_purchase_key,v_payload);
    raise exception 'Purchase accepted a negative unit price';
  exception when others then
    if sqlerrm = 'Purchase accepted a negative unit price' then raise; end if;
    if position('Invalid purchase quantity or price' in sqlerrm)=0 then raise; end if;
  end;
  if exists(select 1 from public.purchases where invoice_number='TEST-PURCHASE-INVALID') then
    raise exception 'Rejected purchase left a partial purchase header';
  end if;
  select quantity into v_quantity from public.products
  where id='30000000-0000-4000-8000-000000000003';
  if v_quantity <> 0 then raise exception 'Rejected purchase changed stock'; end if;

  -- Expenses and their Money Out ledger event commit atomically and replay safely.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'category','Shop Rent',
    'description','Synthetic December rent',
    'amount',1250.50,
    'expense_date','2026-12-21',
    'payment_method','jazzcash'
  );
  v_expense_result := public.commit_expense(v_business,v_expense_key,v_payload);
  if v_expense_result->>'success'<>'true'
     or v_expense_result->>'replayed'<>'false'
     or (v_expense_result->>'amount')::numeric<>1250.50
     or v_expense_result->>'expense_id' is null
     or v_expense_result->>'ledger_entry_id' is null then
    raise exception 'Expense posting did not return its expense and ledger evidence: %',v_expense_result;
  end if;
  v_expense_id := (v_expense_result->>'expense_id')::uuid;
  v_expense_ledger_id := (v_expense_result->>'ledger_entry_id')::uuid;
  if not exists(select 1 from public.expenses
      where id=v_expense_id and business_id=v_business and branch_id=v_branch
        and category='Shop Rent' and description='Synthetic December rent'
        and amount=1250.50 and expense_date='2026-12-21'
        and idempotency_key=v_expense_key) then
    raise exception 'Expense record was not persisted with the expected business fields';
  end if;
  if (select count(*) from public.cash_ledger_entries
      where id=v_expense_ledger_id and business_id=v_business and branch_id=v_branch
        and entry_type='expense_payment' and direction='out' and amount=1250.50
        and payment_method='jazzcash' and source_table='expenses'
        and source_id=v_expense_id and idempotency_key=v_expense_key)<>1 then
    raise exception 'Expense Money Out ledger event is missing or mismatched';
  end if;

  v_expense_replay := public.commit_expense(v_business,v_expense_key,v_payload);
  if v_expense_replay->>'success'<>'true'
     or v_expense_replay->>'replayed'<>'true'
     or v_expense_replay->>'expense_id'<>v_expense_id::text
     or v_expense_replay->>'ledger_entry_id'<>v_expense_ledger_id::text then
    raise exception 'Expense retry did not return the original expense and ledger entry: %',v_expense_replay;
  end if;
  if (select count(*) from public.expenses where business_id=v_business and idempotency_key=v_expense_key)<>1
     or (select count(*) from public.cash_ledger_entries where business_id=v_business and idempotency_key=v_expense_key)<>1 then
    raise exception 'Expense retry created duplicate expense or cash ledger rows';
  end if;

  v_expense_failed:=false;
  begin
    perform public.commit_expense(
      v_business,v_expense_key,v_payload || jsonb_build_object('payment_method','cash')
    );
  exception when others then
    if position('does not match its original cash ledger payment' in sqlerrm)=0 then raise; end if;
    v_expense_failed:=true;
  end;
  if not v_expense_failed then raise exception 'Expense retry accepted a changed payment method'; end if;

  v_expense_failed:=false;
  begin
    perform public.commit_expense(
      v_business,v_expense_key,v_payload || jsonb_build_object('amount',1251.50)
    );
  exception when others then
    if position('different expense' in sqlerrm)=0 then raise; end if;
    v_expense_failed:=true;
  end;
  if not v_expense_failed then raise exception 'Expense retry accepted a changed amount'; end if;

  -- Missing original ledger evidence must never be reported as a successful retry.
  v_payload := jsonb_build_object(
    'branch_id',v_branch,'category','Utilities','description','Synthetic ledger guard',
    'amount',50,'expense_date','2026-12-21','payment_method','bank'
  );
  v_expense_result := public.commit_expense(v_business,v_expense_missing_key,v_payload);
  delete from public.cash_ledger_entries where business_id=v_business and idempotency_key=v_expense_missing_key;
  v_expense_failed:=false;
  begin
    perform public.commit_expense(v_business,v_expense_missing_key,v_payload);
  exception when others then
    if position('does not match its original cash ledger payment' in sqlerrm)=0 then raise; end if;
    v_expense_failed:=true;
  end;
  if not v_expense_failed then raise exception 'Expense retry acknowledged missing cash ledger evidence'; end if;

  -- Staff without branch create permission cannot post an expense or ledger outflow.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  v_expense_failed:=false;
  begin
    perform public.commit_expense(
      v_business,'50000000-0000-4000-8000-000000000019',
      jsonb_build_object(
        'branch_id',v_branch,'category','Other','description','Unauthorized expense',
        'amount',99,'expense_date','2026-12-21','payment_method','cash'
      )
    );
    raise exception 'Unauthorized expense posting unexpectedly succeeded';
  exception when others then
    if sqlerrm='Unauthorized expense posting unexpectedly succeeded' then raise; end if;
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
    v_expense_failed:=true;
  end;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  if not v_expense_failed
     or exists(select 1 from public.expenses where business_id=v_business and description='Unauthorized expense')
     or exists(select 1 from public.cash_ledger_entries where business_id=v_business and party_label='Unauthorized expense') then
    raise exception 'Unauthorized expense posting changed expense or cash ledger data';
  end if;

  if has_table_privilege('authenticated','public.expenses','INSERT')
     or has_table_privilege('authenticated','public.expenses','UPDATE')
     or has_table_privilege('authenticated','public.expenses','DELETE') then
    raise exception 'Authenticated role has direct mutation privileges on immutable expenses';
  end if;

  -- Voucher code constraints, normalized uniqueness and POS redemption are server-enforced.
  insert into public.vouchers(
    business_id,branch_id,code,discount_type,discount_value,min_purchase,max_uses,used_count,expires_on,is_active
  ) values (
    v_business,v_branch,'WELCOME10','percent',10,0,1,0,
    (pg_catalog.now() at time zone 'Asia/Karachi')::date,true
  );
  v_voucher_failed:=false;
  begin
    insert into public.vouchers(
      business_id,branch_id,code,discount_type,discount_value
    ) values (v_business,v_branch,'WELCOME10','fixed',5);
  exception when unique_violation then v_voucher_failed:=true;
  end;
  if not v_voucher_failed then raise exception 'Duplicate normalized voucher code was accepted'; end if;

  select loyalty_points into v_points_before from public.customers
  where id='60000000-0000-4000-8000-000000000001';
  v_payload := jsonb_build_object(
    'branch_id',v_branch,
    'customer_id','60000000-0000-4000-8000-000000000001',
    'invoice_number','TEST-POS-VOUCHER-001',
    'voucher_code','welcome10',
    'discount',0,'received',135,'payment_method','cash',
    'items',jsonb_build_array(
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',1),
      jsonb_build_object('product_id','30000000-0000-4000-8000-000000000002','quantity',1)
    )
  );
  v_voucher_result := public.commit_pos_sale(v_business,v_voucher_key,v_payload);
  v_voucher_sale_id := (v_voucher_result->>'sale_id')::uuid;
  if (v_voucher_result->>'subtotal')::numeric<>150
     or (v_voucher_result->>'voucher_discount')::numeric<>15
     or (v_voucher_result->>'total')::numeric<>135
     or v_voucher_result->>'voucher_code'<>'WELCOME10'
     or (v_voucher_result->>'loyalty_points_earned')::integer<>1 then
    raise exception 'Voucher POS discount/loyalty calculation incorrect: %',v_voucher_result;
  end if;
  select used_count into v_count from public.vouchers
  where business_id=v_business and branch_id=v_branch and code='WELCOME10';
  if v_count<>1 then raise exception 'Voucher use count was not incremented exactly once'; end if;
  if (select count(*) from public.voucher_redemptions where voucher_id=(
      select id from public.vouchers where business_id=v_business and branch_id=v_branch and code='WELCOME10'
    ) and sale_id=v_voucher_sale_id and discount_amount=15)<>1 then
    raise exception 'Voucher redemption audit row missing';
  end if;
  if (select loyalty_points from public.customers where id='60000000-0000-4000-8000-000000000001')<>v_points_before+1 then
    raise exception 'Voucher POS did not award expected customer loyalty point';
  end if;

  v_voucher_replay := public.commit_pos_sale(v_business,v_voucher_key,v_payload);
  if v_voucher_replay->>'sale_id'<>v_voucher_sale_id::text then
    raise exception 'Voucher POS retry did not return original sale';
  end if;
  select used_count into v_count from public.vouchers
  where business_id=v_business and branch_id=v_branch and code='WELCOME10';
  if v_count<>1 then raise exception 'Voucher POS retry incremented use count twice'; end if;
  if (select count(*) from public.voucher_redemptions where sale_id=v_voucher_sale_id)<>1 then
    raise exception 'Voucher POS retry created duplicate redemption';
  end if;

  -- Reusing a completed voucher sale key with a changed payload must be rejected.
  v_voucher_failed:=false;
  begin
    perform public.commit_pos_sale(
      v_business,v_voucher_key,v_payload || jsonb_build_object('notes','changed voucher request')
    );
  exception when others then
    if position('different request' in sqlerrm)=0 then raise; end if;
    v_voucher_failed:=true;
  end;
  if not v_voucher_failed then raise exception 'Voucher sale idempotency key accepted a changed payload'; end if;
  select used_count into v_count from public.vouchers
  where business_id=v_business and branch_id=v_branch and code='WELCOME10';
  if v_count<>1 or (select count(*) from public.voucher_redemptions where sale_id=v_voucher_sale_id)<>1 then
    raise exception 'Changed voucher replay altered usage or redemption history';
  end if;

  select quantity into v_voucher_stock_before from public.products
  where id='30000000-0000-4000-8000-000000000001';
  v_voucher_failed:=false;
  begin
    perform public.commit_pos_sale(
      v_business,v_voucher_second_key,
      jsonb_build_object(
        'branch_id',v_branch,'invoice_number','TEST-POS-VOUCHER-OVERUSE',
        'voucher_code','WELCOME10','discount',0,'received',90,'payment_method','cash',
        'items',jsonb_build_array(jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',1))
      )
    );
  exception when others then
    if position('Voucher usage limit reached' in sqlerrm)=0 then raise; end if;
    v_voucher_failed:=true;
  end;
  if not v_voucher_failed then raise exception 'Voucher max_uses limit was bypassed'; end if;
  select quantity into v_quantity from public.products
  where id='30000000-0000-4000-8000-000000000001';
  if v_quantity<>v_voucher_stock_before then raise exception 'Rejected voucher overuse changed stock'; end if;
  if exists(select 1 from public.sales where invoice_number='TEST-POS-VOUCHER-OVERUSE') then
    raise exception 'Rejected voucher overuse left a sale';
  end if;

  insert into public.vouchers(
    business_id,branch_id,code,discount_type,discount_value,expires_on,is_active
  ) values (
    v_business,v_branch,'EXPIRED1','fixed',5,
    (pg_catalog.now() at time zone 'Asia/Karachi')::date-1,true
  );
  v_voucher_failed:=false;
  begin
    perform public.commit_pos_sale(
      v_business,v_voucher_expired_key,
      jsonb_build_object(
        'branch_id',v_branch,'invoice_number','TEST-POS-VOUCHER-EXPIRED',
        'voucher_code','EXPIRED1','discount',0,'received',95,'payment_method','cash',
        'items',jsonb_build_array(jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',1))
      )
    );
  exception when others then
    if position('Voucher has expired' in sqlerrm)=0 then raise; end if;
    v_voucher_failed:=true;
  end;
  if not v_voucher_failed then raise exception 'Expired voucher was accepted'; end if;

  v_voucher_failed:=false;
  begin
    insert into public.vouchers(business_id,branch_id,code,discount_type,discount_value)
    values(v_business,v_branch,'bad code','fixed',5);
  exception when check_violation then v_voucher_failed:=true;
  end;
  if not v_voucher_failed then raise exception 'Non-normalized voucher code was accepted'; end if;

  v_voucher_failed:=false;
  begin
    insert into public.vouchers(business_id,branch_id,code,discount_type,discount_value)
    values(v_business,'20000000-0000-4000-8000-000000000002','CROSSBRANCH','fixed',5);
  exception when foreign_key_violation then v_voucher_failed:=true;
  end;
  if not v_voucher_failed then raise exception 'Voucher with mismatched branch/business was accepted'; end if;

  -- A user without branch create access must be denied before transaction writes.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  begin
    perform public.commit_pos_sale(
      v_business,'50000000-0000-4000-8000-000000000005',
      jsonb_build_object('branch_id',v_branch,'items',jsonb_build_array(
        jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',1)
      ))
    );
    raise exception 'User without branch create permission was allowed to sell';
  exception when others then
    if sqlerrm = 'User without branch create permission was allowed to sell' then raise; end if;
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
  end;
  if (select count(*) from public.sales where business_id=v_business) <> 3 then
    raise exception 'Unauthorized POS request created a sale';
  end if;

  perform set_config('request.jwt.claim.sub','',false);
  begin
    perform public.commit_purchase(
      v_business,'50000000-0000-4000-8000-000000000006',
      jsonb_build_object('branch_id',v_branch,'supplier_name','Unauthenticated','items',jsonb_build_array(
        jsonb_build_object('product_id','30000000-0000-4000-8000-000000000002','quantity',1,'purchase_price',1)
      ))
    );
    raise exception 'Unauthenticated purchase was allowed';
  exception when others then
    if sqlerrm = 'Unauthenticated purchase was allowed' then raise; end if;
    if position('Authentication required' in sqlerrm)=0 then raise; end if;
  end;
end;
$test$;

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
set role authenticated;
do $voucher_guard$
declare
  v_failed boolean := false;
begin
  begin
    update public.vouchers set used_count=0
    where business_id='10000000-0000-4000-8000-000000000001'
      and branch_id='20000000-0000-4000-8000-000000000001'
      and code='WELCOME10';
    raise exception 'Direct voucher usage-count update unexpectedly succeeded';
  exception when others then
    if position('Voucher used_count is managed by POS checkout' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Voucher usage counter was directly changed'; end if;
end;
$voucher_guard$;
reset role;

-- Voucher redemption must be denied before any transaction or voucher mutation
-- when the caller has no create permission for the selected branch.
do $voucher_authorization$
declare
  v_used_before integer;
  v_sales_before integer;
  v_redemptions_before integer;
  v_requests_before integer;
  v_stock_before numeric;
  v_denied boolean := false;
begin
  select used_count into v_used_before from public.vouchers
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001'
    and code='WELCOME10';
  select count(*) into v_sales_before from public.sales
  where business_id='10000000-0000-4000-8000-000000000001';
  select count(*) into v_redemptions_before from public.voucher_redemptions
  where business_id='10000000-0000-4000-8000-000000000001';
  select count(*) into v_requests_before from public.business_transaction_requests
  where business_id='10000000-0000-4000-8000-000000000001' and operation='pos_sale';
  select quantity into v_stock_before from public.products
  where id='30000000-0000-4000-8000-000000000001';

  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  begin
    perform public.commit_pos_sale(
      '10000000-0000-4000-8000-000000000001',
      '50000000-0000-4000-8000-000000000016',
      jsonb_build_object(
        'branch_id','20000000-0000-4000-8000-000000000001',
        'invoice_number','UNAUTHORIZED-VOUCHER-REDEMPTION',
        'voucher_code','WELCOME10',
        'items',jsonb_build_array(
          jsonb_build_object('product_id','30000000-0000-4000-8000-000000000001','quantity',1)
        )
      )
    );
    raise exception 'Unauthorized voucher redemption unexpectedly succeeded';
  exception when others then
    if sqlerrm='Unauthorized voucher redemption unexpectedly succeeded' then raise; end if;
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
    v_denied:=true;
  end;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);
  if not v_denied then raise exception 'Unauthorized voucher redemption was not denied'; end if;
  if (select count(*) from public.sales
      where business_id='10000000-0000-4000-8000-000000000001')<>v_sales_before
     or (select count(*) from public.voucher_redemptions
      where business_id='10000000-0000-4000-8000-000000000001')<>v_redemptions_before
     or (select used_count from public.vouchers
      where business_id='10000000-0000-4000-8000-000000000001'
        and branch_id='20000000-0000-4000-8000-000000000001'
        and code='WELCOME10')<>v_used_before
     or (select count(*) from public.business_transaction_requests
      where business_id='10000000-0000-4000-8000-000000000001' and operation='pos_sale')<>v_requests_before
     or (select quantity from public.products
      where id='30000000-0000-4000-8000-000000000001')<>v_stock_before then
    raise exception 'Unauthorized voucher redemption changed sales, requests, stock, redemption history or usage count';
  end if;
end;
$voucher_authorization$;

select 'POS and purchase PostgreSQL integration checks passed' as result;
