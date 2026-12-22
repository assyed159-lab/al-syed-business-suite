-- Execute against the disposable PostgreSQL fixture after applying
-- 20261222110000_cloud_stock_transfers_atomic.sql.

insert into public.businesses(id)
values ('10000000-0000-4000-8000-000000000001');

insert into public.business_admins(business_id,user_id)
values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');

insert into public.branches(id,business_id,name,is_active) values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Source',true),
  ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Destination',true);

insert into public.products(
  id,business_id,branch_id,name,code,barcode,sku,purchase_price,sale_price,quantity
) values
  ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Test Lotion','ITEM-001','100000000001','SKU-001',100,150,10),
  ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Test Cream','ITEM-002','100000000022','SKU-022',200,300,5),
  ('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','Test Cream','ITEM-002','100000000002','SKU-002',210,320,3),
  ('30000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Barcode Conflict Item','ITEM-003','100000000002','SKU-003',50,80,4),
  ('30000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','SKU Conflict Item','ITEM-004','100000000004','SKU-002',60,90,6);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);

do $test$
declare
  v_result jsonb;
  v_source numeric;
  v_destination numeric;
  v_destination_id uuid;
  v_count integer;
  v_before integer;
  v_after integer;
begin
  -- Every transfer foreign key has a supporting index.
  if not exists (select 1 from pg_indexes where schemaname='public' and indexname='stock_transfers_source_branch_fk_idx')
     or not exists (select 1 from pg_indexes where schemaname='public' and indexname='stock_transfers_destination_branch_fk_idx')
     or not exists (select 1 from pg_indexes where schemaname='public' and indexname='stock_transfers_source_product_fk_idx')
     or not exists (select 1 from pg_indexes where schemaname='public' and indexname='stock_transfers_destination_product_fk_idx') then
    raise exception 'Stock transfer foreign key indexes are missing';
  end if;

  -- The SECURITY DEFINER transfer RPC must not be executable by anon.
  if has_function_privilege('anon','public.commit_stock_transfer(uuid,uuid,uuid,uuid,numeric,text,uuid)','EXECUTE') then
    raise exception 'Anonymous role can execute the stock transfer RPC';
  end if;
  if not has_function_privilege('authenticated','public.commit_stock_transfer(uuid,uuid,uuid,uuid,numeric,text,uuid)','EXECUTE') then
    raise exception 'Authenticated role cannot execute the stock transfer RPC';
  end if;

  -- The hardening migration must remove the stale seven-argument stock RPC.
  if to_regprocedure('public.adjust_inventory_stock(uuid,uuid,uuid,numeric,text,text,uuid)') is not null then
    raise exception 'Legacy stock adjustment overload remains callable';
  end if;
  if to_regprocedure('public.adjust_inventory_stock(uuid,uuid,uuid,numeric,numeric,text,text,uuid)') is null then
    raise exception 'Guarded stock adjustment RPC is missing';
  end if;

  -- First transfer creates a branch-specific destination product row.
  v_result := public.commit_stock_transfer(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000001',
    2.5,
    'First transfer',
    '50000000-0000-4000-8000-000000000001'
  );
  if v_result->>'success' <> 'true' or v_result->>'replayed' <> 'false' then
    raise exception 'Initial transfer did not return success: %', v_result;
  end if;

  select quantity into v_source from public.products
  where id='30000000-0000-4000-8000-000000000001';
  if v_source <> 7.5 then raise exception 'Source stock mismatch: %', v_source; end if;

  select id, quantity into v_destination_id, v_destination from public.products
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000002'
    and code='ITEM-001';
  if v_destination_id is null or v_destination <> 2.5 then
    raise exception 'Destination product creation/quantity mismatch: %, %', v_destination_id, v_destination;
  end if;

  select count(*) into v_count from public.stock_movements
  where business_id='10000000-0000-4000-8000-000000000001';
  if v_count <> 2 then raise exception 'Expected exactly two stock movements, got %', v_count; end if;

  -- Replaying the exact same request must not move stock twice.
  v_result := public.commit_stock_transfer(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000001',
    2.5,
    'First transfer',
    '50000000-0000-4000-8000-000000000001'
  );
  if v_result->>'replayed' <> 'true' then raise exception 'Idempotent replay was not acknowledged: %', v_result; end if;

  select quantity into v_source from public.products
  where id='30000000-0000-4000-8000-000000000001';
  if v_source <> 7.5 then raise exception 'Replay deducted source stock twice: %', v_source; end if;
  select count(*) into v_count from public.stock_movements
  where business_id='10000000-0000-4000-8000-000000000001';
  if v_count <> 2 then raise exception 'Replay created duplicate stock movements: %', v_count; end if;

  -- The same idempotency key with a changed quantity must be rejected.
  begin
    perform public.commit_stock_transfer(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000001',
      1.5,
      'First transfer',
      '50000000-0000-4000-8000-000000000001'
    );
    raise exception 'Changed transfer payload unexpectedly replayed';
  exception when others then
    if sqlerrm = 'Changed transfer payload unexpectedly replayed' then raise; end if;
    if position('already used for a different stock transfer' in sqlerrm)=0 then raise; end if;
  end;

  -- A barcode collision in the destination branch must fail without moving stock.
  begin
    perform public.commit_stock_transfer(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000004',
      1,
      'Barcode collision',
      '50000000-0000-4000-8000-000000000008'
    );
    raise exception 'Destination barcode collision unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Destination barcode collision unexpectedly succeeded' then raise; end if;
    if position('already uses this barcode' in sqlerrm)=0 then raise; end if;
  end;

  -- A SKU collision in the destination branch must fail without moving stock.
  begin
    perform public.commit_stock_transfer(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000005',
      1,
      'SKU collision',
      '50000000-0000-4000-8000-000000000009'
    );
    raise exception 'Destination SKU collision unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Destination SKU collision unexpectedly succeeded' then raise; end if;
    if position('already uses this SKU' in sqlerrm)=0 then raise; end if;
  end;

  -- Existing destination product receives stock without creating a duplicate.
  v_result := public.commit_stock_transfer(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000002',
    2,
    'Existing destination item',
    '50000000-0000-4000-8000-000000000002'
  );
  if v_result->>'success' <> 'true' then raise exception 'Existing destination transfer failed: %', v_result; end if;
  select quantity into v_destination from public.products
  where id='30000000-0000-4000-8000-000000000003';
  if v_destination <> 5 then raise exception 'Existing destination quantity mismatch: %', v_destination; end if;

  -- Unsupported precision is rejected before any stock mutation.
  begin
    perform public.commit_stock_transfer(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000001',
      1.2345,
      'Excess precision',
      '50000000-0000-4000-8000-000000000007'
    );
    raise exception 'Excess precision transfer unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Excess precision transfer unexpectedly succeeded' then raise; end if;
    if position('up to three decimal places' in sqlerrm) = 0 then raise; end if;
  end;

  -- Insufficient stock must fail without creating a transfer or changing stock.
  begin
    perform public.commit_stock_transfer(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000001',
      100,
      'Insufficient stock',
      '50000000-0000-4000-8000-000000000003'
    );
    raise exception 'Insufficient stock request unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Insufficient stock request unexpectedly succeeded' then raise; end if;
    if position('not have enough stock' in sqlerrm) = 0 then raise; end if;
  end;

  select quantity into v_source from public.products
  where id='30000000-0000-4000-8000-000000000001';
  if v_source <> 7.5 then raise exception 'Failed transfer changed source stock: %', v_source; end if;

  -- Same item code is allowed in a different branch, but not twice in one branch.
  begin
    insert into public.products(business_id,branch_id,name,code,quantity)
    values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Duplicate','ITEM-001',0);
    raise exception 'Duplicate same-branch item code unexpectedly succeeded';
  exception when unique_violation then
    null;
  end;

 
  -- A signed-in user who is not a business admin must be denied.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  begin
    perform public.commit_stock_transfer(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000001',
      1,
      'Non-admin attempt',
      '50000000-0000-4000-8000-000000000005'
    );
    raise exception 'Non-admin stock transfer unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Non-admin stock transfer unexpectedly succeeded' then raise; end if;
    if position('Only a business admin' in sqlerrm) = 0 then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);

  -- Missing authentication must also be rejected.
  perform set_config('request.jwt.claim.sub','',false);
  begin
    perform public.commit_stock_transfer(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000001',
      1,
      'Unauthenticated attempt',
      '50000000-0000-4000-8000-000000000006'
    );
    raise exception 'Unauthenticated stock transfer unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Unauthenticated stock transfer unexpectedly succeeded' then raise; end if;
    if position('Authentication required' in sqlerrm) = 0 then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);

  -- Inactive destination branches are rejected before stock changes.
  update public.branches set is_active=false
  where id='20000000-0000-4000-8000-000000000002';
  begin
    perform public.commit_stock_transfer(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000001',
      1,
      'Inactive destination',
      '50000000-0000-4000-8000-000000000004'
    );
    raise exception 'Inactive destination transfer unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Inactive destination transfer unexpectedly succeeded' then raise; end if;
    if position('must be active' in sqlerrm) = 0 then raise; end if;
  end;
  -- Manual adjustment uses the expected-quantity guard and records exactly one movement.
  select quantity into v_source from public.products
  where id='30000000-0000-4000-8000-000000000001';
  select count(*) into v_before from public.stock_movements;
  v_result := public.adjust_inventory_stock(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000001',
    v_source,
    v_source + 1,
    'Manual adjustment audit test',
    'addition',
    '50000000-0000-4000-8000-000000000010'
  );
  if v_result->>'success' <> 'true' or v_result->>'replayed' <> 'false' then
    raise exception 'Guarded manual stock adjustment failed: %', v_result;
  end if;
  select count(*) into v_after from public.stock_movements;
  if v_after <> v_before + 1 then
    raise exception 'Manual stock adjustment must create exactly one audit movement; before %, after %', v_before, v_after;
  end if;

  -- Replaying the same manual adjustment must not change stock or duplicate its movement.
  v_result := public.adjust_inventory_stock(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000001',
    v_source,
    v_source + 1,
    'Manual adjustment audit test',
    'addition',
    '50000000-0000-4000-8000-000000000010'
  );
  if v_result->>'replayed' <> 'true' then
    raise exception 'Manual stock adjustment replay was not acknowledged: %', v_result;
  end if;
  select count(*) into v_count from public.stock_movements;
  if v_count <> v_after then raise exception 'Manual stock adjustment replay duplicated movement'; end if;

  -- A stale expected quantity must be rejected before changing stock.
  begin
    perform public.adjust_inventory_stock(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000001',
      v_source,
      v_source + 2,
      'Stale manual adjustment test',
      'addition',
      '50000000-0000-4000-8000-000000000011'
    );
    raise exception 'Stale manual stock adjustment unexpectedly succeeded';
  exception when others then
    if sqlerrm = 'Stale manual stock adjustment unexpectedly succeeded' then raise; end if;
    if position('Stock changed since this screen was loaded' in sqlerrm) = 0 then raise; end if;
  end;
  select count(*) into v_count from public.stock_movements;
  if v_count <> v_after then raise exception 'Rejected stale adjustment created a stock movement'; end if;

  -- Audit suppression is private to trusted transaction RPCs, not a client GUC.
  -- Both legacy browser-set flags observed in deployed migration history must be ignored.
  select count(*) into v_before from public.stock_movements;
  perform set_config('app.skip_stock_movement_trigger','true',true);
  update public.products
  set quantity=quantity+1
  where id='30000000-0000-4000-8000-000000000001';
  select count(*) into v_after from public.stock_movements;
  if v_after <> v_before + 1 then
    raise exception 'Legacy app.skip_stock_movement_trigger flag bypassed stock audit';
  end if;

  select count(*) into v_before from public.stock_movements;
  perform set_config('al_syed.skip_stock_movement','true',true);
  update public.products
  set quantity=quantity+1
  where id='30000000-0000-4000-8000-000000000001';
  select count(*) into v_after from public.stock_movements;
  if v_after <> v_before + 1 then
    raise exception 'Legacy al_syed.skip_stock_movement flag bypassed stock audit';
  end if;
  if has_table_privilege('authenticated','private.stock_movement_suppressions','INSERT') then
    raise exception 'Authenticated role can insert trusted stock suppression markers';
  end if;

end;
$test$;

-- Verify RLS under the actual authenticated role, not the table-owner role.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
do $admin_read$
declare v_count integer;
begin
  select count(*) into v_count from public.stock_transfers;
  if v_count < 1 then
    raise exception 'Business admin cannot read stock transfer history';
  end if;
  if has_table_privilege('authenticated','public.stock_transfers','INSERT')
     or has_table_privilege('authenticated','public.stock_transfers','UPDATE')
     or has_table_privilege('authenticated','public.stock_transfers','DELETE') then
    raise exception 'Authenticated users have unexpected direct stock transfer write privileges';
  end if;
  if has_table_privilege('anon','public.stock_transfers','SELECT') then
    raise exception 'Anonymous users can read stock transfer history';
  end if;
end;
$admin_read$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $non_admin_read$
declare v_count integer;
begin
  select count(*) into v_count from public.stock_transfers;
  if v_count <> 0 then
    raise exception 'Non-admin user can read business stock transfer history';
  end if;
end;
$non_admin_read$;
commit;


select 'cloud stock transfer PostgreSQL integration checks passed' as result;
