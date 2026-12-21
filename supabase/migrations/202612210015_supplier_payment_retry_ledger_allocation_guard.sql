-- Harden idempotent supplier-payment retries.
-- A retry is only acknowledged when the original purchase allocations and
-- append-only cash-ledger outflow still match the original payment event.
DO $guard$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'public.commit_supplier_payment(uuid,uuid,jsonb)'::regprocedure
  );

  v_old := $old$
    select coalesce(jsonb_agg(jsonb_build_object('purchase_id',a.purchase_id,'amount',a.amount)),'[]'::jsonb)
      into v_result
    from public.supplier_payment_allocations a
    where a.business_id=p_business_id and a.payment_event_id=v_existing.id;
    return jsonb_build_object('success',true,'payment_event_id',v_existing.id,'amount',v_existing.amount,'allocations',v_result,'replayed',true);
$old$;

  v_new := $new$
    select coalesce(jsonb_agg(jsonb_build_object('purchase_id',a.purchase_id,'amount',a.amount)),'[]'::jsonb),
           coalesce(sum(a.amount),0)
      into v_result, v_alloc
    from public.supplier_payment_allocations a
    join public.purchases p on p.id=a.purchase_id
      and p.business_id=a.business_id and p.branch_id=a.branch_id
      and p.supplier_id=a.supplier_id
    where a.business_id=p_business_id and a.branch_id=v_branch_id
      and a.supplier_id=v_supplier_id and a.payment_event_id=v_existing.id;
    if v_alloc <> v_existing.amount then
      raise exception 'Supplier payment retry does not match its original purchase allocations';
    end if;
    if not exists (
      select 1 from public.cash_ledger_entries l
      where l.business_id=p_business_id
        and l.idempotency_key=p_idempotency_key
        and l.branch_id=v_branch_id
        and l.entry_type='supplier_payment'
        and l.direction='out'
        and l.amount=v_existing.amount
        and l.payment_method=v_payment_method
        and l.source_table='supplier_payment_events'
        and l.source_id=v_existing.id
        and l.source_event_id=v_existing.id
    ) then
      raise exception 'Supplier payment retry does not match its original cash ledger entry';
    end if;
    return jsonb_build_object('success',true,'payment_event_id',v_existing.id,'amount',v_existing.amount,'allocations',v_result,'replayed',true);
$new$;

  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Expected supplier payment replay block not found; migration aborted';
  END IF;

  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END
$guard$;

REVOKE ALL ON FUNCTION public.commit_supplier_payment(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_supplier_payment(uuid,uuid,jsonb) TO authenticated;
