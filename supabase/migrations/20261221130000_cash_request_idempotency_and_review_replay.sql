-- Idempotent cash request creation and safe approval replay verification.

ALTER TABLE public.cash_register_transactions
  ADD COLUMN IF NOT EXISTS idempotency_key uuid;

CREATE UNIQUE INDEX IF NOT EXISTS cash_register_transactions_business_idempotency_uidx
  ON public.cash_register_transactions (business_id,idempotency_key)
  WHERE idempotency_key IS NOT NULL;

DROP FUNCTION IF EXISTS public.create_cash_register_request(uuid,uuid,text,numeric,text,text);

CREATE OR REPLACE FUNCTION public.create_cash_register_request(
  p_business_id uuid,
  p_branch_id uuid,
  p_idempotency_key uuid,
  p_transaction_type text,
  p_amount numeric,
  p_reason text,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing public.cash_register_transactions%rowtype;
  v_id uuid;
  v_amount numeric(14,2) := round(p_amount,2);
  v_reason text := pg_catalog.btrim(coalesce(p_reason,''));
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_notes,'')),'');
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_business_id IS NULL OR p_branch_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Business, branch and idempotency key are required';
  END IF;
  IF p_transaction_type IS NULL OR p_transaction_type NOT IN ('cash_in','cash_out') THEN
    RAISE EXCEPTION 'Invalid cash movement type';
  END IF;
  IF p_amount IS NULL OR p_amount<=0 OR p_amount>999999999999
     OR p_amount<>round(p_amount,2) THEN
    RAISE EXCEPTION 'Invalid cash amount';
  END IF;
  IF pg_catalog.length(v_reason) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Reason 1 se 200 characters ka hona chahiye';
  END IF;
  IF pg_catalog.length(coalesce(v_notes,''))>1000 THEN
    RAISE EXCEPTION 'Notes 1000 characters se zyada nahi ho sakte';
  END IF;
  IF NOT public.has_branch_access(p_business_id,p_branch_id,'create') THEN
    RAISE EXCEPTION 'Branch create permission required';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_id::text||':'||p_idempotency_key::text,0)
  );

  SELECT * INTO v_existing
  FROM public.cash_register_transactions
  WHERE business_id=p_business_id AND idempotency_key=p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.branch_id<>p_branch_id
       OR v_existing.transaction_type<>p_transaction_type
       OR v_existing.amount<>v_amount
       OR v_existing.reason<>v_reason
       OR v_existing.notes IS DISTINCT FROM v_notes
       OR v_existing.created_by<>v_user_id THEN
      RAISE EXCEPTION 'Cash request idempotency key was used with a different payload';
    END IF;
    RETURN jsonb_build_object(
      'success',true,'request_id',v_existing.id,
      'status',v_existing.status,'replayed',true
    );
  END IF;

  INSERT INTO public.cash_register_transactions(
    business_id,branch_id,transaction_type,amount,reason,notes,
    status,created_by,idempotency_key
  ) VALUES (
    p_business_id,p_branch_id,p_transaction_type,v_amount,v_reason,v_notes,
    'pending',v_user_id,p_idempotency_key
  ) RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'success',true,'request_id',v_id,'status','pending','replayed',false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_cash_register_request(uuid,uuid,uuid,text,numeric,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_cash_register_request(uuid,uuid,uuid,text,numeric,text,text) TO authenticated;

DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$
    select l.id into v_ledger_id
    from public.cash_ledger_entries l
    where l.business_id = p_business_id
      and l.source_table = 'cash_register_transactions'
      and l.source_id = p_request_id;
    return jsonb_build_object(
$old$;
  v_new text := $new$
    select l.id into v_ledger_id
    from public.cash_ledger_entries l
    where l.business_id = p_business_id
      and l.source_table = 'cash_register_transactions'
      and l.source_id = p_request_id
      and l.entry_type = case v_request.transaction_type
        when 'cash_in' then 'approved_cash_in'
        when 'cash_out' then 'approved_cash_out'
        else null
      end;

    if v_request.review_note is distinct from v_note then
      raise exception 'Cash request was already reviewed with a different review note';
    end if;
    if p_status='approved' and v_ledger_id is null then
      raise exception 'Previously approved cash request has no matching ledger entry; manual reconciliation required';
    end if;
    if p_status='rejected' and exists (
      select 1 from public.cash_ledger_entries l
      where l.business_id=p_business_id
        and l.source_table='cash_register_transactions'
        and l.source_id=p_request_id
    ) then
      raise exception 'Rejected cash request unexpectedly has a ledger entry; manual reconciliation required';
    end if;

    return jsonb_build_object(
$new$;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'public.review_cash_register_request(uuid,uuid,text,text)'::regprocedure
  );
  IF pg_catalog.strpos(v_definition,'Previously approved cash request has no matching ledger entry')=0 THEN
    IF pg_catalog.strpos(v_definition,v_old)=0 THEN
      RAISE EXCEPTION 'Expected cash review replay block not found; migration aborted';
    END IF;
    v_definition := pg_catalog.replace(v_definition,v_old,v_new);
    EXECUTE v_definition;
  END IF;
END
$migration$;

REVOKE ALL ON FUNCTION public.review_cash_register_request(uuid,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_cash_register_request(uuid,uuid,text,text) TO authenticated;
