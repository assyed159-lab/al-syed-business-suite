-- Atomic supplier payment posting: allocate oldest outstanding purchases and update cash ledger.
create or replace function public.commit_supplier_payment(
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
  v_supplier_id uuid;
  v_supplier_name text;
  v_amount numeric(14,2);
  v_remaining numeric(14,2);
  v_due numeric(14,2);
  v_payment_method text;
  v_payment_date date;
  v_reference text;
  v_note text;
  v_event_id uuid;
  v_purchase record;
  v_alloc numeric(14,2);
  v_existing public.supplier_payment_events%rowtype;
  v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid supplier payment request';
  end if;

  v_branch_id := nullif(p_payload->>'branch_id','')::uuid;
  v_supplier_id := nullif(p_payload->>'supplier_id','')::uuid;
  v_amount := nullif(p_payload->>'amount','')::numeric;
  v_payment_date := coalesce(nullif(p_payload->>'payment_date','')::date,current_date);
  v_reference := nullif(pg_catalog.btrim(coalesce(p_payload->>'reference','')),'');
  v_note := nullif(pg_catalog.btrim(coalesce(p_payload->>'note','')),'');
  v_payment_method := case lower(pg_catalog.btrim(coalesce(p_payload->>'payment_method','cash')))
    when 'cash' then 'cash'
    when 'jazzcash' then 'jazzcash'
    when 'easypaisa' then 'easypaisa'
    when 'bank' then 'bank'
    when 'card' then 'card'
    else 'other'
  end;

  if v_branch_id is null or v_supplier_id is null or v_amount is null or v_amount <= 0 then
    raise exception 'Branch, supplier and a positive payment amount are required';
  end if;
  if not public.has_branch_access(p_business_id,v_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text || ':' || v_supplier_id::text,0));

  select s.name into v_supplier_name
  from public.suppliers s
  where s.id=v_supplier_id and s.business_id=p_business_id and s.branch_id=v_branch_id;
  if not found then raise exception 'Supplier not found in selected branch'; end if;

  select e.* into v_existing
  from public.supplier_payment_events e
  where e.business_id=p_business_id and e.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.supplier_id <> v_supplier_id or v_existing.amount <> v_amount then
      raise exception 'Idempotency key was already used for a different payment';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('purchase_id',a.purchase_id,'amount',a.amount)),'[]'::jsonb)
      into v_result
    from public.supplier_payment_allocations a
    where a.business_id=p_business_id and a.payment_event_id=v_existing.id;
    return jsonb_build_object('success',true,'payment_event_id',v_existing.id,'amount',v_existing.amount,'allocations',v_result,'replayed',true);
  end if;

  select coalesce(sum(p.remaining),0) into v_due
  from public.purchases p
  where p.business_id=p_business_id and p.branch_id=v_branch_id
    and p.supplier_id=v_supplier_id and p.remaining>0;
  if v_amount > v_due then
    raise exception 'Payment exceeds current supplier outstanding balance (Rs. %)',v_due;
  end if;

  insert into public.supplier_payment_events(
    business_id,branch_id,supplier_id,supplier_name,amount,payment_method,
    payment_date,reference,note,idempotency_key,paid_by
  ) values (
    p_business_id,v_branch_id,v_supplier_id,v_supplier_name,v_amount,v_payment_method,
    v_payment_date,v_reference,v_note,p_idempotency_key,v_user_id
  ) returning id into v_event_id;

  v_remaining := v_amount;
  for v_purchase in
    select p.id,p.remaining,p.paid
    from public.purchases p
    where p.business_id=p_business_id and p.branch_id=v_branch_id
      and p.supplier_id=v_supplier_id and p.remaining>0
    order by p.purchase_date asc,p.created_at asc,p.id asc
    for update
  loop
    exit when v_remaining<=0;
    v_alloc := least(v_remaining,v_purchase.remaining);
    insert into public.supplier_payment_allocations(
      business_id,branch_id,supplier_id,payment_event_id,purchase_id,amount
    ) values (
      p_business_id,v_branch_id,v_supplier_id,v_event_id,v_purchase.id,v_alloc
    );
    update public.purchases
      set paid=paid+v_alloc,remaining=greatest(remaining-v_alloc,0)
    where id=v_purchase.id and business_id=p_business_id;
    v_remaining := v_remaining-v_alloc;
  end loop;

  if v_remaining>0 then raise exception 'Supplier outstanding changed while payment was being posted'; end if;

  insert into public.cash_ledger_entries(
    business_id,branch_id,entry_type,direction,amount,payment_method,
    source_table,source_id,source_event_id,idempotency_key,created_by,
    occurred_at,reference,party_label,metadata
  ) values (
    p_business_id,v_branch_id,'supplier_payment','out',v_amount,v_payment_method,
    'supplier_payment_events',v_event_id,v_event_id,p_idempotency_key,v_user_id,
    v_payment_date::timestamptz,v_reference,v_supplier_name,
    jsonb_build_object('supplier_id',v_supplier_id,'payment_event_id',v_event_id)
  );

  select coalesce(jsonb_agg(jsonb_build_object('purchase_id',a.purchase_id,'amount',a.amount)),'[]'::jsonb)
    into v_result
  from public.supplier_payment_allocations a
  where a.business_id=p_business_id and a.payment_event_id=v_event_id;

  return jsonb_build_object('success',true,'payment_event_id',v_event_id,'amount',v_amount,'allocations',v_result,'replayed',false);
end;
$function$;

revoke all on function public.commit_supplier_payment(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_supplier_payment(uuid,uuid,jsonb) to authenticated;

comment on function public.commit_supplier_payment(uuid,uuid,jsonb) is
  'Atomically posts supplier payment, allocates it FIFO against outstanding purchases, updates purchase balances and writes cash ledger.';
