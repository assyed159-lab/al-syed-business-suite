-- Ensure the POS replay ledger evidence is tied to the selected branch.
DO $$
DECLARE
  v_definition text;
  v_old text := '         and l.idempotency_key=sp.idempotency_key' || E'\n' || '         and l.source_event_id=sp.id';
  v_new text := '         and l.idempotency_key=sp.idempotency_key' || E'\n' || '         and l.branch_id=v_branch_id' || E'\n' || '         and l.source_event_id=sp.id';
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'and l.branch_id=v_branch_id' || E'\n' || '         and l.source_event_id=sp.id') > 0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'Expected POS receipt ledger join anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_pos_sale(uuid,uuid,jsonb) TO authenticated;
