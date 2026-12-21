-- Repair/ensure the branch lookup used by the customer payment replay
-- evidence guard. Safe to re-run and harmless when migration 024 already
-- includes the lookup.
DO $$
DECLARE
  v_definition text;
  v_old text := E'  if found then\n    if v_existing.sale_id <> v_sale_id';
  v_new text := E'  if found then\n    select s.branch_id into v_existing_branch_id\n    from public.sales s\n    where s.id=v_existing.sale_id and s.business_id=p_business_id;\n    if not found then raise exception ''Existing payment invoice is missing''; end if;\n    if v_existing.sale_id <> v_sale_id';
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_customer_payment(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'select s.branch_id into v_existing_branch_id') > 0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'Expected customer payment replay validation anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END
$$;
