create or replace function public.commit_customer_payment(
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
  v_sale_id uuid;
  v_amount numeric(14,2);
  v_method text;
  v_reference text;
  v_note text;
  v_sale public.sales%rowtype;
  v_existing public.sale_payments%rowtype;
  v_payment_id uuid;
  v_ledger_id uuid;
  v_remaining numeric(14,2);
  v_received numeric(14,2);
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null or coalesce(jsonb_typeof(p_payload),'') <> 'object' then
    raise exception 'Invalid customer payment request';
  end if;

  v_branch_id := nullif(p_payload->>'branch_id','')::uuid;
  v_sale_id := nullif(p_payload->>'sale_id','')::uuid;
  v_amount := nullif(p_payload->>'amount','')::numeric;
  v_method := case lower(pg_catalog.btrim(coalesce(p_payload->>'payment_method','cash')))
    when 'cash' then 'cash'
    when 'jazzcash' then 'jazzcash'
    when 'easypaisa' then 'easypaisa'
    when 'bank' then 'bank'
    when 'card' then 'card'
    else 'other'
  end;
  v_reference := nullif(pg_catalog.btrim(coalesce(p_payload->>'reference','')),'');
  v_note := nullif(pg_catalog.btrim(coalesce(p_payload->>'note','')),'');

  if v_branch_id is null or v_sale_id is null or v_amount is null or v_amount <= 0 or v_amount > 999999999999 then
    raise exception 'Branch, invoice and positive payment amount are required';
  end if;
  if pg_catalog.length(coalesce(v_reference,'')) > 160 or pg_catalog.length(coalesce(v_note,'')) > 1000 then
    raise exception 'Payment reference or note is too long';
  end if;
  if not public.has_branch_access(p_business_id,v_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_id::text || ':' || p_idempotency_key::text,0)
  );

  select sp.* into v_existing
  from public.sale_payments sp
  where sp.business_id=p_business_id and sp.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.sale_id <> v_sale_id
       or v_existing.entry_type <> 'receipt'
       or v_existing.amount <> v_amount
       or v_existing.payment_method <> v_method
       or v_existing.reference is distinct from v_reference
       or v_existing.note is distinct from v_note then
      raise exception 'Idempotency key was already used for a different customer payment';
    end if;
    select l.id into v_ledger_id
    from public.cash_ledger_entries l
    where l.business_id=p_business_id and l.idempotency_key=p_idempotency_key;
    return jsonb_build_object('success',true,'payment_id',v_existing.id,'ledger_entry_id',v_ledger_id,'amount',v_existing.amount,'replayed',true);
  end if;

  select s.* into v_sale
  from public.sales s
  where s.id=v_sale_id and s.business_id=p_business_id and s.branch_id=v_branch_id
  for update;
  if not found then raise exception 'Invoice not found in selected branch'; end if;
  if v_amount > v_sale.remaining then raise exception 'Payment exceeds current invoice outstanding balance'; end if;

  v_received := round(v_sale.received + v_amount,2);
  v_remaining := greatest(round(v_sale.total - v_received,2),0);

  insert into public.sale_payments(
    business_id,sale_id,entry_type,amount,payment_method,reference,note,idempotency_key,received_by
  ) values (
    p_business_id,v_sale_id,'receipt',v_amount,v_method,v_reference,v_note,p_idempotency_key,v_user_id
  ) returning id into v_payment_id;

  update public.sales
  set received=v_received,remaining=v_remaining
  where id=v_sale_id and business_id=p_business_id;

  insert into public.cash_ledger_entries(
    business_id,branch_id,entry_type,direction,amount,payment_method,
    source_table,source_id,source_event_id,idempotency_key,created_by,
    occurred_at,reference,party_label,metadata
  ) values (
    p_business_id,v_branch_id,'customer_collection','in',v_amount,v_method,
    'sales',v_sale_id,v_payment_id,p_idempotency_key,v_user_id,
    now(),coalesce(v_reference,v_sale.invoice_number),v_sale.customer_name,
    jsonb_build_object('sale_id',v_sale_id,'payment_id',v_payment_id,'invoice_number',v_sale.invoice_number,'note',v_note)
  ) returning id into v_ledger_id;

  return jsonb_build_object(
    'success',true,'payment_id',v_payment_id,'ledger_entry_id',v_ledger_id,
    'sale_id',v_sale_id,'invoice_number',v_sale.invoice_number,
    'amount',v_amount,'received',v_received,'remaining',v_remaining,'replayed',false
  );
end;
$function$;

revoke all on function public.commit_customer_payment(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_customer_payment(uuid,uuid,jsonb) to authenticated;

comment on function public.commit_customer_payment(uuid,uuid,jsonb) is
  'Atomically posts an invoice collection, updates outstanding balance, and records cash ledger inflow with idempotency and branch authorization.';
