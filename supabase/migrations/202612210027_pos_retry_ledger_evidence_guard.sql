-- Verify POS idempotent replays against the persisted invoice and receipt ledger.
DO $$
DECLARE
  v_definition text;
  v_old text := '    if v_existing is not null then' || E'\n' || '      return v_existing;' || E'\n' || '    end if;';
  v_new text := $block$
    if v_existing is not null then
      if not exists (
        select 1 from public.sales s
        where s.id=(v_existing->>'sale_id')::uuid
          and s.business_id=p_business_id
          and s.branch_id=v_branch_id
          and s.invoice_number=v_existing->>'invoice_number'
      ) then
        raise exception 'Existing POS sale is missing; retry cannot be acknowledged';
      end if;
      if (coalesce(nullif(v_existing->>'received','')::numeric,0) > 0) and not exists (
        select 1
        from public.sale_payments sp
        join public.cash_ledger_entries l
          on l.business_id=sp.business_id
         and l.idempotency_key=sp.idempotency_key
         and l.branch_id=v_branch_id
         and l.source_event_id=sp.id
         and l.source_table='sales'
         and l.source_id=sp.sale_id
         and l.entry_type='sale_receipt'
         and l.direction='in'
         and l.amount=sp.amount
         and l.payment_method=sp.payment_method
        where sp.business_id=p_business_id
          and sp.sale_id=(v_existing->>'sale_id')::uuid
          and sp.idempotency_key=p_idempotency_key
          and sp.entry_type='receipt'
          and sp.amount=(v_existing->>'received')::numeric
      ) then
        raise exception 'Existing POS receipt is missing matching cash ledger evidence';
      end if;
      return v_existing;
    end if;
$block$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'Existing POS receipt is missing matching cash ledger evidence') > 0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'Expected POS replay block not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) TO authenticated;
