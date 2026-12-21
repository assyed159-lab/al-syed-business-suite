-- Prevent future-dated supplier payments.
-- Keep supplier payment posting available only through the authenticated RPC.
DO $$
DECLARE
  v_definition text;
  v_anchor text := '  if not public.has_branch_access(p_business_id,v_branch_id,''create'') then';
  v_guard text := '  if v_payment_date > (pg_catalog.now() at time zone ''Asia/Karachi'')::date then' || E'\n' ||
                  '    raise exception ''Supplier payment date cannot be in the future'';' || E'\n' ||
                  '  end if;' || E'\n' || v_anchor;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_supplier_payment(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'Supplier payment date cannot be in the future') > 0 THEN
    RETURN;
  END IF;
  IF pg_catalog.strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Expected branch permission anchor not found; no changes applied';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_anchor, v_guard);
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.commit_supplier_payment(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_supplier_payment(uuid,uuid,jsonb) TO authenticated;
