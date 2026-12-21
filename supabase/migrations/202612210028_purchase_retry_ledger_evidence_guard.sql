-- Verify purchase retries against the saved purchase, initial allocation and ledger.
DO $$
DECLARE
  v_definition text;
  v_old text := '    if v_existing is not null then return v_existing; end if;';
  v_new text := $block$
    if v_existing is not null then
      if not exists (
        select 1 from public.purchases p
        where p.id=(v_existing->>'purchase_id')::uuid
          and p.business_id=p_business_id
          and p.branch_id=v_branch_id
          and round(p.total,2)=round((v_existing->>'total')::numeric,2)
          and round(p.paid,2)=round((v_existing->>'paid')::numeric,2)
          and round(p.remaining,2)=round((v_existing->>'remaining')::numeric,2)
      ) then
        raise exception 'Existing purchase is missing or its balances differ; retry cannot be acknowledged';
      end if;
      if (coalesce(nullif(v_existing->>'paid','')::numeric,0) > 0) and not exists (
        select 1
        from public.supplier_payment_events e
        join public.supplier_payment_allocations a
          on a.business_id=e.business_id
         and a.payment_event_id=e.id
         and a.purchase_id=(v_existing->>'purchase_id')::uuid
        join public.cash_ledger_entries l
          on l.business_id=e.business_id
         and l.idempotency_key=e.idempotency_key
         and l.source_event_id=e.id
         and l.source_table='purchases'
         and l.source_id=(v_existing->>'purchase_id')::uuid
         and l.entry_type='purchase_payment'
         and l.direction='out'
         and l.amount=e.amount
         and l.payment_method=e.payment_method
        where e.business_id=p_business_id
          and e.branch_id=v_branch_id
          and e.idempotency_key=p_idempotency_key
          and e.supplier_id=(v_existing->>'supplier_id')::uuid
          and round(e.amount,2)=round((v_existing->>'paid')::numeric,2)
          and round(a.amount,2)=round(e.amount,2)
      ) then
        raise exception 'Existing purchase payment is missing matching allocation or cash ledger evidence';
      end if;
      return v_existing;
    end if;
$block$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_purchase(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'Existing purchase payment is missing matching allocation or cash ledger evidence') > 0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'Expected purchase replay block not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.commit_purchase(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_purchase(uuid,uuid,jsonb) TO authenticated;
