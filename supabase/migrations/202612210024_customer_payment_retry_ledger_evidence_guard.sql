-- Harden customer payment idempotent retries: a stored payment is only
-- acknowledged as committed when its exact append-only ledger evidence exists.
DO $$
DECLARE
  v_definition text;
  v_old text := $old$
    select l.id into v_ledger_id
    from public.cash_ledger_entries l
    where l.business_id=p_business_id and l.idempotency_key=p_idempotency_key;
    return jsonb_build_object('success',true,'payment_id',v_existing.id,'ledger_entry_id',v_ledger_id,'amount',v_existing.amount,'replayed',true);
$old$;
  v_new text := $new$
    select l.id into v_ledger_id
    from public.cash_ledger_entries l
    where l.business_id=p_business_id
      and l.idempotency_key=p_idempotency_key
      and l.branch_id=v_existing_branch_id
      and l.entry_type='customer_collection'
      and l.direction='in'
      and l.amount=v_existing.amount
      and l.payment_method=v_existing.payment_method
      and l.source_table='sales'
      and l.source_id=v_existing.sale_id
      and l.source_event_id=v_existing.id;
    if not found then
      raise exception 'Existing customer payment is missing its matching cash ledger entry; do not retry with a new key';
    end if;
    return jsonb_build_object('success',true,'payment_id',v_existing.id,'ledger_entry_id',v_ledger_id,'amount',v_existing.amount,'replayed',true);
$new$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_customer_payment(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'Existing customer payment is missing its matching cash ledger entry') > 0 THEN
    RETURN;
  END IF;
  IF pg_catalog.strpos(v_definition, v_old)=0 THEN
    RAISE EXCEPTION 'Expected customer payment replay block not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,'  v_payment_id uuid;','  v_payment_id uuid;' || E'\n  v_existing_branch_id uuid;');
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_definition := pg_catalog.replace(v_definition,
    E'  if found then\n    if v_existing.sale_id <> v_sale_id',
    E'  if found then\n    select s.branch_id into v_existing_branch_id from public.sales s where s.id=v_existing.sale_id and s.business_id=p_business_id;\n    if not found then raise exception ''Existing payment invoice is missing''; end if;\n    if v_existing.sale_id <> v_sale_id');
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.commit_customer_payment(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_customer_payment(uuid,uuid,jsonb) TO authenticated;
