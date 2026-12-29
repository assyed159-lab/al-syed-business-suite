begin;

-- Customer Store Credit is a sensitive financial action. It must never inherit
-- the legacy branch-level create grant when its nested module object is absent.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.has_branch_module_access(uuid,uuid,text,text,text)'::regprocedure
  ) into v_definition;
  v_old := 'p_module in (''purchases'',''expenses'',''supplier_payments'',''customer_payments'',''cash_register'',''reports'')';
  v_new := 'p_module in (''purchases'',''expenses'',''supplier_payments'',''customer_payments'',''cash_register'',''reports'',''customers'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one strict module allow-list in has_branch_module_access; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef(
    'public.issue_customer_store_credit(uuid,uuid,jsonb)'::regprocedure
  ) into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,v_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,v_branch_id,''customers'',''view_financials'',null) or not public.has_branch_module_access(p_business_id,v_branch_id,''customers'',''issue_store_credit'',null) then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one store credit issue authorization guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Customer store credit issue permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one store credit issue permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef(
    'public.redeem_customer_store_credit(uuid,uuid,jsonb)'::regprocedure
  ) into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,v_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,v_branch_id,''customers'',''view_financials'',null) or not public.has_branch_module_access(p_business_id,v_branch_id,''customers'',''redeem_store_credit'',null) then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one store credit redemption authorization guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Customer store credit redemption permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one store credit redemption permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  -- Extend the trusted provisioning RPC without changing its service-role-only
  -- execution boundary or the validation for existing permission modules.
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'v_cash_register jsonb; v_reports jsonb;';
  v_new := 'v_cash_register jsonb; v_reports jsonb; v_customers jsonb;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff provisioning declaration; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''purchases'',''expenses'',''supplier_payments'',''customer_payments'',''cash_register'',''reports'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''purchases'',''expenses'',''supplier_payments'',''customer_payments'',''cash_register'',''reports'',''customers'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff permission allow-list; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'if jsonb_typeof(p_permissions->''reports'') is not null and jsonb_typeof(p_permissions->''reports'')<>''object'' then raise exception ''Reports permissions must be an object''; end if;
 if exists(select 1 from jsonb_each(coalesce(p_permissions->''reports'',''{}''::jsonb)) e where e.key not in (''view'',''export'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Reports permission''; end if;';
  v_new := v_old || ' if jsonb_typeof(p_permissions->''customers'') is not null and jsonb_typeof(p_permissions->''customers'')<>''object'' then raise exception ''Customer permissions must be an object''; end if; if exists(select 1 from jsonb_each(coalesce(p_permissions->''customers'',''{}''::jsonb)) e where e.key not in (''issue_store_credit'',''redeem_store_credit'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Customer Store Credit permission''; end if;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Reports permission validation block; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  -- Match the stable SQL statement prefix, not its formatting-dependent column list.
  -- The original provisioning function formats its column list across multiple lines.
  v_old := 'insert into public.branch_memberships';
  v_new := ' if jsonb_typeof(p_permissions->''customers'')=''object'' then
  v_customers:=jsonb_build_object(
   ''issue_store_credit'',coalesce((p_permissions#>>''{customers,issue_store_credit}'')::boolean,false),
   ''redeem_store_credit'',coalesce((p_permissions#>>''{customers,redeem_store_credit}'')::boolean,false)
  );
  v_permissions:=v_permissions||jsonb_build_object(''customers'',v_customers);
 end if;
' || v_old;
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff membership persistence point; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
end;
$migration$;

commit;