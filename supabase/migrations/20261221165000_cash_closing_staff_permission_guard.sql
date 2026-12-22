-- Restore the explicit staff close-day permission after the later
-- daily-closing idempotency migration recreated the RPC as admin-only.
DO $cash_closing_permission_guard$
DECLARE
  v_definition text;
  v_old text := $old$
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business admin can close the register';
  end if;
  if not public.has_branch_access(p_business_id,p_branch_id,'view') then
    raise exception 'Branch view permission required';
  end if;
$old$;
  v_new text := $new$
  if not public.has_branch_access(p_business_id,p_branch_id,'cash_register.close_day') then
    raise exception 'Cash register close permission required';
  end if;
$new$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'public.close_cash_register_day(uuid,uuid,date,jsonb,text)'::regprocedure
  );

  IF pg_catalog.strpos(v_definition, 'cash_register.close_day') > 0
     AND pg_catalog.strpos(v_definition, 'Only a business admin can close the register') = 0 THEN
    RETURN;
  END IF;

  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Expected admin-only cash closing guard not found; migration aborted';
  END IF;

  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  IF pg_catalog.strpos(v_definition, 'cash_register.close_day') = 0
     OR pg_catalog.strpos(v_definition, 'Only a business admin can close the register') > 0
     OR pg_catalog.strpos(v_definition, 'Branch view permission required') > 0 THEN
    RAISE EXCEPTION 'Could not install staff close-day permission check';
  END IF;

  EXECUTE v_definition;
END
$cash_closing_permission_guard$;

REVOKE ALL ON FUNCTION public.close_cash_register_day(uuid,uuid,date,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.close_cash_register_day(uuid,uuid,date,jsonb,text) TO authenticated;
