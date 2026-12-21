-- Tie a purchase's initial supplier-payment event and ledger row to the
-- purchase transaction idempotency key. This preserves atomic retry evidence.
DO $migration$
DECLARE
  v_definition text;
  v_old_event text;
  v_new_event text;
  v_old_ledger text;
  v_new_ledger text;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_purchase(uuid,uuid,jsonb)'::regprocedure);
  v_old_event := $old_event$
      'Initial payment for purchase', gen_random_uuid(), v_user_id
$old_event$;
  v_new_event := $new_event$
      'Initial payment for purchase', p_idempotency_key, v_user_id
$new_event$;
  v_old_ledger := $old_ledger$
      gen_random_uuid(), v_user_id, v_invoice_number, v_supplier_name,
$old_ledger$;
  v_new_ledger := $new_ledger$
      p_idempotency_key, v_user_id, v_invoice_number, v_supplier_name,
$new_ledger$;

  IF pg_catalog.strpos(v_definition, v_old_event) = 0 THEN
    RAISE EXCEPTION 'Expected initial supplier-payment event key not found; migration aborted';
  END IF;
  IF pg_catalog.strpos(v_definition, v_old_ledger) = 0 THEN
    RAISE EXCEPTION 'Expected initial purchase ledger key not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old_event, v_new_event);
  v_definition := pg_catalog.replace(v_definition, v_old_ledger, v_new_ledger);
  EXECUTE v_definition;
END
$migration$;
REVOKE ALL ON FUNCTION public.commit_purchase(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_purchase(uuid,uuid,jsonb) TO authenticated;
