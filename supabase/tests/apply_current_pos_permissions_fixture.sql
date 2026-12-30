-- Bring the disposable canonical RPCs up to the deployed mainline permission guards.
-- This mirrors only the transaction-function changes from 20261223060000 and
-- 20261223080000; the production migrations also patch the staff invitation RPC.
do $fixture$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef('public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'not public.has_branch_access(p_business_id, v_branch_id, ''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id, v_branch_id, ''sales'', ''create'', ''create'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one POS create guard in fixture; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Sales create permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one POS create error in fixture; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'v_discount := round(v_manual_discount + v_voucher_discount, 2);';
  v_new := v_old || E'\n  if v_discount > 0 and not public.has_branch_module_access(p_business_id, v_branch_id, ''sales'', ''discount'', ''create'') then\n    raise exception ''Sales discount permission required'';\n  end if;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one POS discount calculation in fixture; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef('public.commit_sales_return(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,v_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,v_branch_id,''sales'',''create_return'',''create'') then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one return permission guard in fixture; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Sales return permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one return permission error in fixture; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef('public.commit_sales_exchange(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,v_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,v_branch_id,''sales'',''create_exchange'',''create'') then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one exchange permission guard in fixture; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Sales exchange permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one exchange permission error in fixture; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
end;
$fixture$;
