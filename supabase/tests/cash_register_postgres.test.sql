-- PostgreSQL integration tests for cash requests, approval ledger, opening balance and daily close.
-- Run only after the cash register fixture and migrations 018, 008-012, 1300, 1350, 1600 and 1650.

insert into public.businesses(id)
values ('10000000-0000-4000-8000-000000000001');

insert into public.branches(id,business_id,name,is_active)
values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Main',true);

insert into auth.users(id) values
 ('40000000-0000-4000-8000-000000000001'),
 ('40000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000003'),
 ('40000000-0000-4000-8000-000000000004');

insert into public.test_business_members(business_id,user_id) values
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002'),
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000003'),
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000004');

insert into public.test_business_admins(business_id,user_id)
values ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002');

insert into public.test_branch_permissions(business_id,branch_id,user_id,can_create,can_cash_in,can_cash_out,can_close_day) values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',true,true,true,false),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002',true,true,true,true),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000003',false,true,false,true),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000004',false,false,false,false);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',false);

do $test$
declare
  v_request jsonb;
  v_replay jsonb;
  v_review jsonb;
  v_request_id uuid;
  v_ledger_id uuid;
  v_count integer;
  v_failed boolean;
  v_summary jsonb;
  v_closing jsonb;
  v_closing_date date := (pg_catalog.now() at time zone 'Asia/Karachi')::date;
begin
  -- Cash request is pending only; retry with the same payload returns the same row.
  v_request := public.create_cash_register_request(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000001',
    'cash_in',100,'Petty cash','Counter float'
  );
  v_request_id := (v_request->>'request_id')::uuid;
  if v_request->>'status'<>'pending' or v_request->>'replayed'<>'false' then
    raise exception 'New cash request was not pending: %',v_request;
  end if;
  v_replay := public.create_cash_register_request(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000001',
    'cash_in',100,'Petty cash','Counter float'
  );
  if v_replay->>'request_id'<>v_request->>'request_id' or v_replay->>'replayed'<>'true' then
    raise exception 'Cash request retry created a duplicate: %',v_replay;
  end if;
  select count(*) into v_count from public.cash_register_transactions
  where business_id='10000000-0000-4000-8000-000000000001'
    and idempotency_key='80000000-0000-4000-8000-000000000001';
  if v_count<>1 then raise exception 'Cash request idempotency row duplicated'; end if;
  select count(*) into v_count from public.cash_ledger_entries
  where source_table='cash_register_transactions' and source_id=v_request_id;
  if v_count<>0 then raise exception 'Pending request incorrectly affected the ledger'; end if;

  v_failed:=false;
  begin
    perform public.create_cash_register_request(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000001',
      'cash_in',101,'Petty cash','Counter float'
    );
  exception when others then
    if position('different payload' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Cash request key accepted a changed amount'; end if;

  -- Staff cannot approve/reject requests.
  v_failed:=false;
  begin
    perform public.review_cash_register_request(
      '10000000-0000-4000-8000-000000000001',v_request_id,'approved','Staff attempt'
    );
  exception when others then
    if position('Only a business admin' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Staff unexpectedly reviewed a cash request'; end if;

  -- Second request will be rejected and must never create a ledger movement.
  v_request := public.create_cash_register_request(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000002',
    'cash_out',25,'Transport','Taxi fare'
  );
  v_request_id := (v_request->>'request_id')::uuid;

  -- Admin approves first request; approval and one ledger event are atomic.
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',false);
  v_review := public.review_cash_register_request(
    '10000000-0000-4000-8000-000000000001',
    (select id from public.cash_register_transactions where idempotency_key='80000000-0000-4000-8000-000000000001'),
    'approved','Approved petty cash'
  );
  v_ledger_id := (v_review->>'ledger_entry_id')::uuid;
  if v_review->>'status'<>'approved' or v_review->>'replayed'<>'false' or v_ledger_id is null then
    raise exception 'Cash request approval did not return its ledger entry: %',v_review;
  end if;
  v_replay := public.review_cash_register_request(
    '10000000-0000-4000-8000-000000000001',
    (select id from public.cash_register_transactions where idempotency_key='80000000-0000-4000-8000-000000000001'),
    'approved','Approved petty cash'
  );
  if v_replay->>'replayed'<>'true' or v_replay->>'ledger_entry_id'<>v_review->>'ledger_entry_id' then
    raise exception 'Approved cash review did not replay the original ledger event';
  end if;
  select count(*) into v_count from public.cash_ledger_entries
  where source_table='cash_register_transactions'
    and source_id=(select id from public.cash_register_transactions where idempotency_key='80000000-0000-4000-8000-000000000001')
    and entry_type='approved_cash_in' and direction='in' and amount=100;
  if v_count<>1 then raise exception 'Approval replay created duplicate cash ledger entries'; end if;

  v_failed:=false;
  begin
    perform public.review_cash_register_request(
      '10000000-0000-4000-8000-000000000001',
      (select id from public.cash_register_transactions where idempotency_key='80000000-0000-4000-8000-000000000001'),
      'approved','Changed review note'
    );
  exception when others then
    if position('different review note' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Cash approval replay accepted a changed review note'; end if;

  v_failed:=false;
  begin
    perform public.review_cash_register_request(
      '10000000-0000-4000-8000-000000000001',
      (select id from public.cash_register_transactions where idempotency_key='80000000-0000-4000-8000-000000000001'),
      'rejected','Approved petty cash'
    );
  exception when others then
    if position('different decision' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Approved cash request accepted a conflicting rejection'; end if;

  -- Reject second request; replay is safe and creates no cash-ledger entry.
  v_request_id := (select id from public.cash_register_transactions where idempotency_key='80000000-0000-4000-8000-000000000002');
  v_review := public.review_cash_register_request(
    '10000000-0000-4000-8000-000000000001',v_request_id,'rejected','Not approved'
  );
  if v_review->>'status'<>'rejected' or v_review->>'ledger_entry_id' is not null then
    raise exception 'Rejected request unexpectedly returned a ledger entry';
  end if;
  v_replay := public.review_cash_register_request(
    '10000000-0000-4000-8000-000000000001',v_request_id,'rejected','Not approved'
  );
  if v_replay->>'replayed'<>'true' then raise exception 'Rejected review did not replay'; end if;
  select count(*) into v_count from public.cash_ledger_entries
  where source_table='cash_register_transactions' and source_id=v_request_id;
  if v_count<>0 then raise exception 'Rejected request created a cash ledger event'; end if;

  -- Legacy approved rows without a ledger are not falsely reported as posted.
  insert into public.cash_register_transactions(
    id,business_id,branch_id,transaction_type,amount,reason,status,created_by,reviewed_by,reviewed_at
  ) values (
    '90000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'cash_in',5,'Legacy approved request','approved',
    '40000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000002',pg_catalog.now()
  );
  v_failed:=false;
  begin
    perform public.review_cash_register_request(
      '10000000-0000-4000-8000-000000000001',
      '90000000-0000-4000-8000-000000000001','approved',null
    );
  exception when others then
    if position('manual reconciliation required' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Legacy approved request without ledger was falsely accepted'; end if;

  -- Opening balance is idempotent, but only one opening per method is allowed.
  v_review := public.create_cash_opening_balance(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'cash',500,'80000000-0000-4000-8000-000000000003','Opening float'
  );
  v_replay := public.create_cash_opening_balance(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'cash',500,'80000000-0000-4000-8000-000000000003','Opening float'
  );
  if v_review->>'entry_id'<>v_replay->>'entry_id' or v_replay->>'replayed'<>'true' then
    raise exception 'Opening balance retry did not replay';
  end if;
  v_failed:=false;
  begin
    perform public.create_cash_opening_balance(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      'cash',500,'80000000-0000-4000-8000-000000000004','Second opening'
    );
  exception when others then
    if position('Opening balance already exists' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Duplicate opening balance was accepted'; end if;

  v_summary := public.get_cash_ledger_summary(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001'
  );
  if (v_summary->'totals'->>'money_in')::numeric<>600
     or (v_summary->'totals'->>'money_out')::numeric<>0
     or (v_summary->'totals'->>'balance')::numeric<>600
     or (v_summary->'totals'->>'entry_count')::integer<>2 then
    raise exception 'Cash ledger summary is incorrect: %',v_summary;
  end if;

  v_closing := public.close_cash_register_day(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    v_closing_date,
    '{"cash":610}'::jsonb,
    'End of day'
  );
  if (v_closing->>'total_variance')::numeric<>10
     or (v_closing->'variances'->>'cash')::numeric<>10
     or v_closing->>'replayed'<>'false' then
    raise exception 'Cash closing variance or first-submit state is incorrect: %',v_closing;
  end if;

  -- Simulate a later ledger event before the client retries the original close.
  -- The retry must return the original snapshot, not recalculate against newer activity.
  insert into public.cash_ledger_entries(
    business_id,branch_id,entry_type,direction,amount,payment_method,
    source_table,source_id,idempotency_key,created_by
  ) values (
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'test_after_close','in',50,'cash','test_after_close',
    '90000000-0000-4000-8000-000000000099',
    '80000000-0000-4000-8000-000000000099',
    '40000000-0000-4000-8000-000000000001'
  );

  -- Exact retry after a lost response returns the original immutable close.
  v_replay := public.close_cash_register_day(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    v_closing_date,'{"cash":610}'::jsonb,'End of day'
  );
  if v_replay->>'replayed'<>'true'
     or v_replay->>'closing_id'<>v_closing->>'closing_id'
     or v_replay->'system_balances'<>v_closing->'system_balances'
     or v_replay->'variances'<>v_closing->'variances' then
    raise exception 'Exact daily closing retry did not return the original snapshot: %',v_replay;
  end if;

  -- Same date with changed counted amount or note is not an exact retry.
  v_failed:=false;
  begin
    perform public.close_cash_register_day(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      v_closing_date,'{"cash":611}'::jsonb,'End of day'
    );
  exception when others then
    if position('different payload' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Changed daily closing amount was accepted'; end if;

  v_failed:=false;
  begin
    perform public.close_cash_register_day(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      v_closing_date,'{"cash":610}'::jsonb,'Changed note'
    );
  exception when others then
    if position('different payload' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Changed daily closing note was accepted'; end if;

  select count(*) into v_count from public.cash_register_closings
  where business_id='10000000-0000-4000-8000-000000000001'
    and branch_id='20000000-0000-4000-8000-000000000001'
    and closing_date=v_closing_date;
  if v_count<>1 then raise exception 'Daily closing replay created duplicate rows'; end if;

  v_failed:=false;
  begin
    perform public.close_cash_register_day(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      v_closing_date+1,'{"cash":610}'::jsonb,'Future close'
    );
  exception when others then
    if position('Future date' in sqlerrm)=0 then raise; end if;
    v_failed:=true;
  end;
  if not v_failed then raise exception 'Future daily closing was accepted'; end if;
end;
$test$;

select 'Cash register requests, approval ledger, opening balance and daily closing checks passed' as result;


-- The final migration order must retain cash-in/cash-out-specific staff grants.
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000003',false);

do $cash_staff_permissions$
declare
  v_result jsonb;
  v_rejected boolean := false;
begin
  v_result := public.create_cash_register_request(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '80000000-0000-4000-8000-000000000005',
    'cash_in',7,'Staff permitted cash in','Cash-in permission only'
  );
  if v_result->>'status'<>'pending' then
    raise exception 'Staff with cash_register.request_cash_in could not submit cash in: %',v_result;
  end if;

  begin
    perform public.create_cash_register_request(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      '80000000-0000-4000-8000-000000000006',
      'cash_out',7,'Staff denied cash out','Cash-in permission only'
    );
  exception when others then
    if position('Branch create permission required' in sqlerrm)=0 then raise; end if;
    v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'Staff without cash_register.request_cash_out submitted cash out';
  end if;
end
$cash_staff_permissions$;

select 'Cash request staff module permission checks passed' as result;


-- A staff member explicitly granted close_day may close the register; another may not.
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000003',false);

do $cash_close_staff_permission$
declare
  v_result jsonb;
  v_closing_date date := (pg_catalog.now() at time zone 'Asia/Karachi')::date;
begin
  v_result := public.close_cash_register_day(
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    v_closing_date - 1,
    '{"cash":0}'::jsonb,
    'Delegated staff close'
  );
  if v_result->>'success'<>'true' or v_result->>'replayed'<>'false' then
    raise exception 'Staff with cash_register.close_day could not close the register: %',v_result;
  end if;
end
$cash_close_staff_permission$;

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000004',false);

do $cash_close_staff_denied$
declare
  v_rejected boolean := false;
  v_closing_date date := (pg_catalog.now() at time zone 'Asia/Karachi')::date;
begin
  begin
    perform public.close_cash_register_day(
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      v_closing_date - 2,
      '{"cash":0}'::jsonb,
      'Unauthorized staff close'
    );
  exception when others then
    if position('Cash register close permission required' in sqlerrm)=0 then raise; end if;
    v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'Staff without cash_register.close_day closed the register';
  end if;
end
$cash_close_staff_denied$;

select 'Delegated cash closing permission checks passed' as result;
