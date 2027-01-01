\set ON_ERROR_STOP on
insert into public.businesses(id) values ('11111111-1111-4111-8111-111111111111');
insert into public.branches(id,business_id) values
 ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111'),
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111');
insert into public.business_admins(business_id,user_id) values
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.products(id,business_id,branch_id,name,sale_price,purchase_price,quantity) values
 ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','Ring',100,40,10);
insert into public.business_settings(business_id,pos_tax_enabled,pos_tax_rate,pos_tax_label,pos_tax_mode)
values ('11111111-1111-4111-8111-111111111111',false,0,'Tax','exclusive');

insert into public.branch_memberships(business_id,branch_id,user_id,role,permissions) values
 ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc','staff',
  '{"create":true,"sales":{"create":false}}'::jsonb),
 ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd','staff',
  '{"view":true,"sales":{"create":true,"discount":false}}'::jsonb);

select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);

do $tests$
declare
  v_business uuid := '11111111-1111-4111-8111-111111111111';
  v_branch uuid := '22222222-2222-4222-8222-222222222222';
  v_product uuid := '44444444-4444-4444-8444-444444444444';
  v_key uuid := '55555555-5555-4555-8555-555555555555';
  v_result jsonb;
  v_retry jsonb;
  v_payload jsonb;
  v_quantity numeric;
  v_count integer;
begin
  v_payload := jsonb_build_object(
    'branch_id', v_branch,
    'expected_tax_settings', jsonb_build_object('enabled', false, 'rate', 0, 'label', 'Tax', 'mode', 'exclusive'),
    'received', 200,
    'payment_method', 'cash',
    'items', jsonb_build_array(jsonb_build_object(
      'product_id', v_product, 'quantity', 2, 'expected_unit_price', 100
    ))
  );

  v_result := public.commit_offline_pos_sale(v_business, v_key, v_payload);
  if coalesce((v_result->>'success')::boolean,false) is not true
     or nullif(v_result->>'sale_id','') is null
     or nullif(v_result->>'invoice_number','') is null then
    raise exception 'Matching-price offline replay did not return authoritative sale confirmation';
  end if;
  select count(*) into v_count from public.sales where id=(v_result->>'sale_id')::uuid and business_id=v_business and branch_id=v_branch;
  if v_count <> 1 then raise exception 'Canonical POS RPC did not create exactly one sale'; end if;
  select count(*) into v_count from public.sale_items where sale_id=(v_result->>'sale_id')::uuid;
  if v_count <> 1 then raise exception 'Canonical POS RPC did not create exactly one sale item'; end if;
  select count(*) into v_count from public.sale_payments where sale_id=(v_result->>'sale_id')::uuid;
  if v_count <> 1 then raise exception 'Canonical POS RPC did not create exactly one sale payment'; end if;
  select count(*) into v_count from public.cash_ledger_entries where source_id=(v_result->>'sale_id')::uuid and entry_type='sale_receipt';
  if v_count <> 1 then raise exception 'Canonical POS RPC did not create exactly one cash ledger receipt'; end if;
  select quantity into v_quantity from public.products where id=v_product;
  if v_quantity <> 8 then raise exception 'Expected stock 8 after sale, got %', v_quantity; end if;

  -- A retry of the same completed request must return the same result even
  -- after the live product price changes.
  update public.products set sale_price=120 where id=v_product;
  v_retry := public.commit_offline_pos_sale(v_business, v_key, v_payload);
  if v_retry->>'sale_id' is distinct from v_result->>'sale_id' then
    raise exception 'Idempotent retry did not return the original sale';
  end if;
  select count(*) into v_count from public.sales where business_id=v_business and branch_id=v_branch;
  if v_count <> 1 then raise exception 'Idempotent retry created a duplicate canonical sale'; end if;
  select quantity into v_quantity from public.products where id=v_product;
  if v_quantity <> 8 then raise exception 'Retry deducted stock a second time'; end if;

  -- A new offline request with an old cached price must be rejected before
  -- the atomic sale RPC or idempotency registry is touched.
  begin
    perform public.commit_offline_pos_sale(
      v_business, '66666666-6666-4666-8666-666666666666', v_payload
    );
    raise exception 'Expected cached-price drift to be rejected';
  exception when others then
    if sqlerrm not like 'Offline price changed for product %' then raise; end if;
  end;
  select quantity into v_quantity from public.products where id=v_product;
  if v_quantity <> 8 then raise exception 'Price conflict changed stock'; end if;
  select count(*) into v_count from public.business_transaction_requests
    where idempotency_key='66666666-6666-4666-8666-666666666666';
  if v_count <> 0 then raise exception 'Price conflict created an idempotency row'; end if;


  -- Tax settings are locked and compared with the local quote before replay.
  update public.business_settings
  set pos_tax_enabled=true, pos_tax_rate=5, pos_tax_label='Sales Tax', pos_tax_mode='exclusive'
  where business_id=v_business;
  -- A completed idempotent retry must still return its original committed sale.
  v_retry := public.commit_offline_pos_sale(v_business, v_key, v_payload);
  if v_retry->>'sale_id' is distinct from v_result->>'sale_id' then
    raise exception 'Completed offline retry must return its original sale after tax settings change';
  end if;
  begin
    perform public.commit_offline_pos_sale(
      v_business, '12121212-1212-4121-8121-121212121212', v_payload
    );
    raise exception 'Expected changed tax settings to be rejected';
  exception when others then
    if sqlerrm not like 'Offline tax settings changed%' then raise; end if;
  end;
  select count(*) into v_count from public.business_transaction_requests
    where idempotency_key='12121212-1212-4121-8121-121212121212';
  if v_count <> 0 then raise exception 'Tax settings conflict created an idempotency row'; end if;
  select quantity into v_quantity from public.products where id=v_product;
  if v_quantity <> 8 then raise exception 'Tax settings conflict changed stock'; end if;
  update public.business_settings
  set pos_tax_enabled=false, pos_tax_rate=0, pos_tax_label='Tax', pos_tax_mode='exclusive'
  where business_id=v_business;

  -- Missing expected price is rejected.
  begin
    perform public.commit_offline_pos_sale(
      v_business, '77777777-7777-4777-8777-777777777777',
      jsonb_set(v_payload, '{items,0}', jsonb_build_object('product_id',v_product,'quantity',1))
    );
    raise exception 'Expected missing expected_unit_price to be rejected';
  exception when others then
    if sqlerrm not like 'Every offline sale item%' then raise; end if;
  end;

  -- Offline voucher redemption is deliberately unsupported.
  begin
    perform public.commit_offline_pos_sale(
      v_business, '88888888-8888-4888-8888-888888888888',
      v_payload || jsonb_build_object('voucher_code','WELCOME')
    );
    raise exception 'Expected offline voucher to be rejected';
  exception when others then
    if sqlerrm not like 'Offline checkout does not support voucher%' then raise; end if;
  end;

  -- A different payload cannot reuse the successful idempotency key.
  begin
    perform public.commit_offline_pos_sale(
      v_business, v_key,
      jsonb_set(v_payload, '{items,0,quantity}', '3'::jsonb)
    );
    raise exception 'Expected idempotency payload mismatch to be rejected';
  exception when others then
    if sqlerrm not like 'Idempotency key was already used%' then raise; end if;
  end;

  -- Aggregate stock guard remains authoritative for duplicate product lines.
  begin
    perform public.commit_offline_pos_sale(
      v_business, '99999999-9999-4999-8999-999999999999',
      jsonb_build_object('branch_id',v_branch,'expected_tax_settings',jsonb_build_object('enabled',false,'rate',0,'label','Tax','mode','exclusive'),'items',jsonb_build_array(
        jsonb_build_object('product_id',v_product,'quantity',5,'expected_unit_price',120),
        jsonb_build_object('product_id',v_product,'quantity',5,'expected_unit_price',120)
      ))
    );
    raise exception 'Expected aggregate stock shortage to be rejected';
  exception when others then
    if sqlerrm not like 'Insufficient combined cart quantity for product%' then raise; end if;
  end;
  select quantity into v_quantity from public.products where id=v_product;
  if v_quantity <> 8 then raise exception 'Stock changed after aggregate shortage'; end if;

  -- A product from another branch cannot be used.
  begin
    perform public.commit_offline_pos_sale(
      v_business, 'aaaaaaaa-1111-4111-8111-111111111111',
      jsonb_build_object('branch_id',v_branch,'expected_tax_settings',jsonb_build_object('enabled',false,'rate',0,'label','Tax','mode','exclusive'),'items',jsonb_build_array(
        jsonb_build_object('product_id','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','quantity',1,'expected_unit_price',120)
      ))
    );
    raise exception 'Expected cross-branch product to be rejected';
  exception when others then
    if sqlerrm not like 'Product not found in selected branch' then raise; end if;
  end;

  -- Staff without the sales-create grant cannot replay.
  perform set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true);
  begin
    perform public.commit_offline_pos_sale(
      v_business, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', v_payload
    );
    raise exception 'Expected unauthorized user to be rejected';
  exception when others then
    if sqlerrm not like 'Sales create permission required' then raise; end if;
  end;

  if has_function_privilege('anon','public.commit_offline_pos_sale(uuid,uuid,jsonb)','EXECUTE') then
    raise exception 'anon must not execute offline POS RPC';
  end if;
  if not has_function_privilege('authenticated','public.commit_offline_pos_sale(uuid,uuid,jsonb)','EXECUTE') then
    raise exception 'authenticated must execute offline POS RPC';
  end if;

  -- Jewelry and measurement-based stock must retain supported fractional quantities.
  perform set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
  v_payload := jsonb_build_object(
    'branch_id', v_branch,
    'expected_tax_settings', jsonb_build_object('enabled', false, 'rate', 0, 'label', 'Tax', 'mode', 'exclusive'),
    'received', 30,
    'payment_method', 'cash',
    'items', jsonb_build_array(jsonb_build_object(
      'product_id', v_product, 'quantity', 0.25, 'expected_unit_price', 120
    ))
  );
  v_result := public.commit_offline_pos_sale(
    v_business, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', v_payload
  );
  if coalesce((v_result->>'success')::boolean,false) is not true then
    raise exception 'Fractional-quantity offline replay did not succeed';
  end if;
  select quantity into v_quantity from public.products where id=v_product;
  if v_quantity <> 7.75 then
    raise exception 'Fractional offline sale should deduct 0.25 stock, got %',v_quantity;
  end if;

  -- Split tender replay preserves every payment allocation and physical cash/change.
  v_payload := jsonb_build_object(
    'branch_id', v_branch,
    'expected_tax_settings', jsonb_build_object('enabled',false,'rate',0,'label','Tax','mode','exclusive'),
    'received', 120,
    'payment_method', 'other',
    'payment_allocations', jsonb_build_array(
      jsonb_build_object('method','cash','amount',50),
      jsonb_build_object('method','jazzcash','amount',70)
    ),
    'cash_received', 55,
    'items', jsonb_build_array(jsonb_build_object(
      'product_id', v_product, 'quantity', 1, 'expected_unit_price', 120
    ))
  );
  v_result := public.commit_offline_pos_sale(
    v_business, '13131313-1313-4131-8131-131313131313', v_payload
  );
  if coalesce((v_result->>'success')::boolean,false) is not true then
    raise exception 'Split-tender offline replay did not succeed';
  end if;
  select count(*) into v_count from public.sale_payments
    where sale_id=(v_result->>'sale_id')::uuid;
  if v_count <> 2 then raise exception 'Split-tender replay must preserve both payment allocations'; end if;
  select count(*) into v_count from public.cash_ledger_entries
    where source_id=(v_result->>'sale_id')::uuid and entry_type='sale_receipt';
  if v_count <> 2 then raise exception 'Split-tender replay must create one ledger entry per tender'; end if;
  if (select change_amount from public.sales where id=(v_result->>'sale_id')::uuid) <> 5 then
    raise exception 'Split-tender replay did not preserve physical cash change';
  end if;

end;
$tests$;

do $final_staff_permission_replay$
declare
  v_result jsonb;
  v_payload jsonb;
  v_quantity numeric;
begin
  -- A staff row with a legacy root create=true must still respect an explicit
  -- nested sales.create=false after the default-deny migration.
  perform set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true);
  begin
    perform public.commit_offline_pos_sale(
      '11111111-1111-4111-8111-111111111111',
      '14141414-1414-4141-8141-141414141414',
      jsonb_build_object(
        'branch_id','22222222-2222-4222-8222-222222222222',
        'expected_tax_settings',jsonb_build_object('enabled',false,'rate',0,'label','Tax','mode','exclusive'),
        'received',120,'payment_method','cash',
        'items',jsonb_build_array(jsonb_build_object(
          'product_id','44444444-4444-4444-8444-444444444444',
          'quantity',1,'expected_unit_price',120
        ))
      )
    );
    raise exception 'Explicit sales.create=false must block offline replay';
  exception when others then
    if sqlerrm<>'Sales create permission required' then raise; end if;
  end;

  -- A staff row with an explicit sales.create grant can use the same guarded
  -- replay RPC, while the existing canonical POS RPC still owns the sale.
  perform set_config('request.jwt.claim.sub','dddddddd-dddd-4ddd-8ddd-dddddddddddd',true);
  v_payload:=jsonb_build_object(
    'branch_id','22222222-2222-4222-8222-222222222222',
    'expected_tax_settings',jsonb_build_object('enabled',false,'rate',0,'label','Tax','mode','exclusive'),
    'received',120,'payment_method','cash',
    'items',jsonb_build_array(jsonb_build_object(
      'product_id','44444444-4444-4444-8444-444444444444',
      'quantity',1,'expected_unit_price',120
    ))
  );
  v_result:=public.commit_offline_pos_sale(
    '11111111-1111-4111-8111-111111111111',
    '15151515-1515-4151-8151-151515151515',
    v_payload
  );
  if coalesce((v_result->>'success')::boolean,false) is not true then
    raise exception 'Explicit sales.create staff permission did not authorize offline replay';
  end if;
  select quantity into v_quantity from public.products
   where id='44444444-4444-4444-8444-444444444444';
  if v_quantity<>5.75 then
    raise exception 'Staff replay should deduct one item exactly once; stock is %',v_quantity;
  end if;
end;
$final_staff_permission_replay$;

select 'offline POS reconciliation tests passed' as result;
