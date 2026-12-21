-- Link each POS ledger receipt to its sale_payments row and use the
-- same idempotency key for both records. No historical rows are rewritten.
do $migration$
declare
  v_definition text;
  v_old text := $old$
      payment_method, source_table, source_id, idempotency_key,
      created_by, reference, party_label, metadata
    ) values (
      v_payment_method, 'sales', v_sale_id, gen_random_uuid(),
      v_user_id, v_invoice_number, v_customer_name,
      jsonb_build_object('sale_id', v_sale_id, 'change_amount', v_change)
    );
$old$;
  v_new text := $new$
      payment_method, source_table, source_id, source_event_id, idempotency_key,
      created_by, reference, party_label, metadata
    ) values (
      v_payment_method, 'sales', v_sale_id,
      (select sp.id from public.sale_payments sp
       where sp.business_id = p_business_id
         and sp.sale_id = v_sale_id
         and sp.idempotency_key = p_idempotency_key),
      p_idempotency_key,
      v_user_id, v_invoice_number, v_customer_name,
      jsonb_build_object('sale_id', v_sale_id, 'change_amount', v_change)
    );
$new$;
begin
  select pg_get_functiondef(p.oid)
    into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'commit_pos_sale'
    and pg_get_function_identity_arguments(p.oid) =
        'p_business_id uuid, p_idempotency_key uuid, p_payload jsonb';

  if v_definition is null then
    raise exception 'commit_pos_sale(uuid, uuid, jsonb) was not found';
  end if;
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected POS ledger insert block was not found; migration stopped safely';
  end if;
  if position(v_new in v_definition) > 0 then
    raise exception 'POS ledger payment link already exists; migration stopped';
  end if;

  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end
$migration$;
