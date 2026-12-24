-- Add Reports page visibility and export grants to the trusted staff assignment RPC.
-- This migration is intentionally layered after Cash Register permissions so the
-- existing inventory, Sales and cash permission checks remain intact.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_cash_register jsonb;';
  v_new := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_cash_register jsonb; v_reports jsonb;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff permission declaration; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''cash_register'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''cash_register'',''reports'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff top-level allow-list; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''cash_register'',''{}''::jsonb)) e where e.key not in (''view'',''request_cash_in'',''request_cash_out'',''approve'',''reject'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Cash Register permission''; end if;';
  v_new := v_old || E'\n if jsonb_typeof(p_permissions->''reports'') is not null and jsonb_typeof(p_permissions->''reports'')<>''object'' then raise exception ''Reports permissions must be an object''; end if;\n if exists(select 1 from jsonb_each(coalesce(p_permissions->''reports'',''{}''::jsonb)) e where e.key not in (''view'',''export'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Reports permission''; end if;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Cash Register validation block; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := E'  v_permissions:=v_permissions||jsonb_build_object(''cash_register'',v_cash_register);\n end if;\n insert into public.branch_memberships';
  v_new := E'  v_permissions:=v_permissions||jsonb_build_object(''cash_register'',v_cash_register);\n end if;\n if jsonb_typeof(p_permissions->''reports'')=''object'' then\n  v_reports:=jsonb_build_object(\n   ''view'',coalesce((p_permissions#>>''{reports,view}'')::boolean,false),\n   ''export'',coalesce((p_permissions#>>''{reports,export}'')::boolean,false)\n  );\n  v_permissions:=v_permissions||jsonb_build_object(''reports'',v_reports);\n end if;\n insert into public.branch_memberships';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Cash Register persistence block; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
end;
$migration$;
-- Add Reports page visibility and export grants to the trusted staff assignment RPC.
-- This migration is intentionally layered after Cash Register permissions so the
-- existing inventory, Sales and cash permission checks remain intact.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_cash_register jsonb;';
  v_new := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_cash_register jsonb; v_reports jsonb;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff permission declaration; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''cash_register'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''cash_register'',''reports'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff top-level allow-list; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''cash_register'',''{}''::jsonb)) e where e.key not in (''view'',''request_cash_in'',''request_cash_out'',''approve'',''reject'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Cash Register permission''; end if;';
  v_new := v_old || E'\n if jsonb_typeof(p_permissions->''reports'') is not null and jsonb_typeof(p_permissions->''reports'')<>''object'' then raise exception ''Reports permissions must be an object''; end if;\n if exists(select 1 from jsonb_each(coalesce(p_permissions->''reports'',''{}''::jsonb)) e where e.key not in (''view'',''export'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Reports permission''; end if;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Cash Register validation block; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := E'  v_permissions:=v_permissions||jsonb_build_object(''cash_register'',v_cash_register);\n end if;\n insert into public.branch_memberships';
  v_new := E'  v_permissions:=v_permissions||jsonb_build_object(''cash_register'',v_cash_register);\n end if;\n if jsonb_typeof(p_permissions->''reports'')=''object'' then\n  v_reports:=jsonb_build_object(\n   ''view'',coalesce((p_permissions#>>''{reports,view}'')::boolean,false),\n   ''export'',coalesce((p_permissions#>>''{reports,export}'')::boolean,false)\n  );\n  v_permissions:=v_permissions||jsonb_build_object(''reports'',v_reports);\n end if;\n insert into public.branch_memberships';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Cash Register persistence block; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
end;
$migration$;