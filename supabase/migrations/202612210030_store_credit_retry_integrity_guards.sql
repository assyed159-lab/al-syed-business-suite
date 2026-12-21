-- Store credit idempotency retries must prove their exact transaction row.
-- Redemption retries must also be tied to the original branch.
DO $$
DECLARE
  v_definition text;
  v_old text := $old$
    select t.id into v_transaction_id from public.customer_store_credit_transactions t
      where t.business_id=p_business_id and t.idempotency_key=p_idempotency_key;
    return jsonb_build_object('success',true,'credit_id',v_existing.id,'transaction_id',v_transaction_id,'remaining',v_existing.remaining,'replayed',true);
$old$;
  v_new text := $new$
    select t.id into v_transaction_id from public.customer_store_credit_transactions t
      where t.business_id=p_business_id
        and t.idempotency_key=p_idempotency_key
        and t.credit_id=v_existing.id
        and t.branch_id=v_branch_id
        and t.customer_id=v_customer_id
        and t.sale_id is not distinct from v_source_sale_id
        and t.transaction_type='issue'
        and t.amount=v_amount
        and t.balance_after=v_amount;
    if v_transaction_id is null then
      raise exception 'Existing store credit is missing its matching issue transaction; retry cannot be acknowledged';
    end if;
    return jsonb_build_object('success',true,'credit_id',v_existing.id,'transaction_id',v_transaction_id,'remaining',v_existing.remaining,'replayed',true);
$new$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.issue_customer_store_credit(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'Existing store credit is missing its matching issue transaction') > 0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'Expected store-credit issue replay block not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END
$$;

DO $$
DECLARE
  v_definition text;
  v_old text := E'    if v_existing.credit_id<>v_credit_id or v_existing.sale_id is distinct from v_sale_id\n      or v_existing.customer_id<>v_customer_id or v_existing.transaction_type<>''redeem''\n      or v_existing.amount<>v_amount then';
  v_new text := E'    if v_existing.credit_id<>v_credit_id or v_existing.sale_id is distinct from v_sale_id\n      or v_existing.customer_id<>v_customer_id or v_existing.branch_id<>v_branch_id\n      or v_existing.transaction_type<>''redeem'' or v_existing.amount<>v_amount then';
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.redeem_customer_store_credit(uuid,uuid,jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, 'v_existing.branch_id<>v_branch_id') > 0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'Expected store-credit redemption replay validation block not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END
$$;
REVOKE ALL ON FUNCTION public.issue_customer_store_credit(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_customer_store_credit(uuid,uuid,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.redeem_customer_store_credit(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_customer_store_credit(uuid,uuid,jsonb) TO authenticated;
