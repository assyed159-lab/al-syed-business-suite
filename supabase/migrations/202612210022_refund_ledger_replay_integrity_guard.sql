-- Harden refund confirmation idempotency replay validation.
-- A replay is accepted only when the existing ledger row exactly matches
-- the original return, branch, amount, payment method, and outgoing event.
DO $$
DECLARE
  v_definition text;
  v_old text := $old$
    if v_existing.source_table<>'sales_returns' or v_existing.source_id<>v_return_id
      or v_existing.entry_type<>'customer_refund' then
      raise exception 'Idempotency key was already used for another cash event';
    end if;
$old$;
  v_new text := $new$
    if v_existing.source_table<>'sales_returns'
      or v_existing.source_id<>v_return_id
      or v_existing.source_event_id<>v_return_id
      or v_existing.branch_id<>v_branch_id
      or v_existing.entry_type<>'customer_refund'
      or v_existing.direction<>'out'
      or v_existing.amount<>v_return.refund_amount
      or v_existing.payment_method<>lower(pg_catalog.btrim(coalesce(v_return.refund_method,'cash'))) then
      raise exception 'Idempotency key was already used for a different or mismatched refund entry';
    end if;
$new$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.confirm_sales_return_refund(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'mismatched refund entry') > 0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_definition, v_old)=0 THEN
    RAISE EXCEPTION 'Expected refund replay guard not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.confirm_sales_return_refund(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_sales_return_refund(uuid,uuid,jsonb) TO authenticated;
