-- Make optional store-credit references deterministic across retries and
-- reject redemption idempotency-key reuse with a changed branch or note.

DO $migration$
DECLARE
  v_definition text;
  v_issue_assignment_old text := $old$
  v_reference := nullif(pg_catalog.btrim(coalesce(p_payload->>'reference','')),'');
$old$;
  v_issue_assignment_new text := $new$
  v_reference := coalesce(nullif(pg_catalog.btrim(coalesce(p_payload->>'reference','')),''),'SC-'||upper(substr(replace(p_idempotency_key::text,'-',''),1,10)));
$new$;
  v_issue_insert_old text := $old$
    coalesce(v_reference,'SC-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
$old$;
  v_issue_insert_new text := $new$
    v_reference,
$new$;
  v_redeem_old text := $old$
    if v_existing.credit_id<>v_credit_id or v_existing.sale_id is distinct from v_sale_id
      or v_existing.customer_id<>v_customer_id or v_existing.branch_id<>v_branch_id
      or v_existing.transaction_type<>'redeem' or v_existing.amount<>v_amount then
$old$;
  v_redeem_new text := $new$
    if v_existing.credit_id<>v_credit_id or v_existing.sale_id is distinct from v_sale_id
      or v_existing.customer_id<>v_customer_id
      or v_existing.branch_id<>v_branch_id
      or v_existing.transaction_type<>'redeem'
      or v_existing.amount<>v_amount
      or v_existing.note is distinct from v_note then
$new$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'public.issue_customer_store_credit(uuid,uuid,jsonb)'::regprocedure
  );
  IF pg_catalog.strpos(v_definition, v_issue_assignment_new) = 0 THEN
    IF pg_catalog.strpos(v_definition, v_issue_assignment_old) = 0 THEN
      RAISE EXCEPTION 'Expected store-credit issue reference assignment not found; migration aborted';
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_issue_assignment_old, v_issue_assignment_new);
  END IF;
  IF pg_catalog.strpos(v_definition, v_issue_insert_new) = 0 THEN
    IF pg_catalog.strpos(v_definition, v_issue_insert_old) = 0 THEN
      RAISE EXCEPTION 'Expected store-credit issue insert reference expression not found; migration aborted';
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_issue_insert_old, v_issue_insert_new);
  END IF;
  EXECUTE v_definition;

  v_definition := pg_catalog.pg_get_functiondef(
    'public.redeem_customer_store_credit(uuid,uuid,jsonb)'::regprocedure
  );
  IF pg_catalog.strpos(v_definition, 'v_existing.note is distinct from v_note') = 0 THEN
    IF pg_catalog.strpos(v_definition, v_redeem_old) = 0 THEN
      RAISE EXCEPTION 'Expected store-credit redemption replay guard not found; migration aborted';
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_redeem_old, v_redeem_new);
    EXECUTE v_definition;
  END IF;
END
$migration$;

REVOKE ALL ON FUNCTION public.issue_customer_store_credit(uuid,uuid,jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.redeem_customer_store_credit(uuid,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.issue_customer_store_credit(uuid,uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_customer_store_credit(uuid,uuid,jsonb) TO authenticated;
