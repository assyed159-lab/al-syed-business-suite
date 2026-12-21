-- Link each POS ledger receipt to its sale_payments row and use the
-- same idempotency key for both records. Historical rows are not rewritten.
do $migration$
declare
  v_definition text;
  v_old_columns text := 'source_id, idempotency_key,';
  v_new_columns text := 'source_id, source_event_id, idempotency_key,';
  v_old_values text := 'v_sale_id, gen_random_uuid(),';
  v_new_values text := 'v_sale_id, (select sp.id from public.sale_payments sp where sp.business_id=p_business_id and sp.sale_id=v_sale_id and sp.idempotency_key=p_idempotency_key), p_idempotency_key,';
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

  if position(v_new_columns in v_definition) > 0
     and position(v_old_values in v_definition) = 0 then
    raise notice 'POS payment linkage is already installed; no change needed';
    return;
  end if;

  if position(v_old_columns in v_definition) = 0
     or position(v_old_values in v_definition) = 0 then
    raise exception 'Expected POS ledger insert tokens were not found; no change applied';
  end if;

  v_definition := replace(v_definition, v_old_columns, v_new_columns);
  v_definition := replace(v_definition, v_old_values, v_new_values);
  execute v_definition;
end
$migration$;
