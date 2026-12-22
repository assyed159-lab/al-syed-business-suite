-- Reassert the staff module-level cash request permissions after the later
-- idempotency migration replaces create_cash_register_request.
DO $cash_request_permission_guard$
DECLARE
  v_definition text;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'public.create_cash_register_request(uuid,uuid,uuid,text,numeric,text,text)'::regprocedure
  );

  IF pg_catalog.strpos(v_definition, 'cash_register.request_cash_in') > 0
     AND pg_catalog.strpos(v_definition, 'cash_register.request_cash_out') > 0
     AND v_definition !~ 'has_branch_access\\([^,]+,[[:space:]]*[^,]+,[[:space:]]*''create''\\)' THEN
    RETURN;
  END IF;

  v_definition := pg_catalog.regexp_replace(
    v_definition,
    'has_branch_access\\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\\)',
    $replace$has_branch_access(\\1,\\2,case when p_transaction_type='cash_in' then 'cash_register.request_cash_in' else 'cash_register.request_cash_out' end)$replace$,
    'g'
  );

  IF pg_catalog.strpos(v_definition, 'cash_register.request_cash_in') = 0
     OR pg_catalog.strpos(v_definition, 'cash_register.request_cash_out') = 0
     OR v_definition ~ 'has_branch_access\\([^,]+,[[:space:]]*[^,]+,[[:space:]]*''create''\\)' THEN
    RAISE EXCEPTION 'Could not restore cash-in/cash-out module permission checks';
  END IF;

  EXECUTE v_definition;
END
$cash_request_permission_guard$;

REVOKE ALL ON FUNCTION public.create_cash_register_request(uuid,uuid,uuid,text,numeric,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_cash_register_request(uuid,uuid,uuid,text,numeric,text,text) TO authenticated;
