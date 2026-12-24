-- Keep voucher expiry aligned with the Pakistan business calendar.
-- Supabase PostgreSQL sessions commonly use UTC; current_date could otherwise
-- expire a voucher five hours before the end of its displayed Pakistan date.
do $migration$
declare
  v_definition text;
  v_old text := 'v_voucher.expires_on < current_date';
  v_new text := 'v_voucher.expires_on < (now() at time zone ''Asia/Karachi'')::date';
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure
  ) into v_definition;

  v_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))
  ) / pg_catalog.length(v_old);

  if v_count <> 1 then
    raise exception 'Expected exactly one voucher expiry guard in commit_pos_sale; found %', v_count;
  end if;

  execute pg_catalog.replace(v_definition, v_old, v_new);
end;
$migration$;
