do $test$
declare
  v_definition text;
  v_security_definer boolean;
  v_settings text[];
  v_old_count integer;
  v_new_count integer;
begin
  select
    pg_catalog.pg_get_functiondef(p.oid),
    p.prosecdef,
    p.proconfig
  into v_definition, v_security_definer, v_settings
  from pg_catalog.pg_proc p
  where p.oid = 'public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure;

  if not v_security_definer then
    raise exception 'Migration must preserve SECURITY DEFINER';
  end if;
  if not coalesce(v_settings @> array['search_path=""'], false) then
    raise exception 'Migration must preserve the empty search_path';
  end if;

  v_old_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, 'v_voucher.expires_on < current_date', ''))
  ) / pg_catalog.length('v_voucher.expires_on < current_date');
  if v_old_count <> 0 then
    raise exception 'Old session-timezone expiry guard remains';
  end if;

  v_new_count := (
    pg_catalog.length(pg_catalog.lower(v_definition))
    - pg_catalog.length(pg_catalog.replace(pg_catalog.lower(v_definition), 'v_voucher.expires_on <', ''))
  ) / pg_catalog.length('v_voucher.expires_on <');
  if v_new_count <> 1 or pg_catalog.position('asia/karachi' in pg_catalog.lower(v_definition)) = 0 then
    raise exception 'Expected one Pakistan-timezone expiry guard; found %', v_new_count;
  end if;

  if (timestamp with time zone '2026-12-18 18:59:59.999+00' at time zone 'Asia/Karachi')::date <> date '2026-12-18' then
    raise exception 'Pakistan date before midnight boundary is incorrect';
  end if;
  if (timestamp with time zone '2026-12-18 19:00:00+00' at time zone 'Asia/Karachi')::date <> date '2026-12-19' then
    raise exception 'Pakistan date at midnight boundary is incorrect';
  end if;
end;
$test$;

select 'Pakistan voucher expiry PostgreSQL migration checks passed' as result;
