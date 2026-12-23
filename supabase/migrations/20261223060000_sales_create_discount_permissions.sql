-- Enforce explicit POS Sales create/discount grants for staff.
-- This migration patches the current deployed function definitions rather than
-- replacing the accounting implementation, preserving all later hardening.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'not public.has_branch_access(p_business_id, v_branch_id, ''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id, v_branch_id, ''sales'', ''create'', ''create'')';
  v_count := (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one POS branch-create guard to patch; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Sales create permission required'';';
  v_count := (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one POS branch permission error to patch; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := 'v_discount := round(v_manual_discount + v_voucher_discount, 2);';
  v_new := v_old || E'\n  if v_discount > 0 and not public.has_branch_module_access(p_business_id, v_branch_id, ''sales'', ''discount'', ''create'') then\n    raise exception ''Sales discount permission required'';\n  end if;';
  v_count := (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one POS discount calculation to patch; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  execute v_definition;

  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb;';
  v_new := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb;';
  v_count := (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one staff provisioning declaration to patch; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'')';
  v_count := (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one staff permission top-level allow-list to patch; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''inventory'',''{}''::jsonb)) e where e.key not in (''view'',''create'',''edit'',''delete'',''adjust_stock'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid inventory permission''; end if;';
  v_new := v_old || E'\n if jsonb_typeof(p_permissions->''sales'') is not null and jsonb_typeof(p_permissions->''sales'')<>''object'' then raise exception ''Sales permissions must be an object''; end if;\n if exists(select 1 from jsonb_each(coalesce(p_permissions->''sales'',''{}''::jsonb)) e where e.key not in (''create'',''discount'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Sales permission''; end if;';
  v_count := (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one staff inventory validation block to patch; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := E'  v_permissions:=v_permissions||jsonb_build_object(''inventory'',v_inventory);\n end if;\n insert into public.branch_memberships';
  v_new := E'  v_permissions:=v_permissions||jsonb_build_object(''inventory'',v_inventory);\n end if;\n if jsonb_typeof(p_permissions->''sales'')=''object'' then\n  v_sales:=jsonb_build_object(\n   ''create'',coalesce((p_permissions#>>''{sales,create}'')::boolean,false),\n   ''discount'',coalesce((p_permissions#>>''{sales,discount}'')::boolean,false)\n  );\n  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n insert into public.branch_memberships';
  v_count := (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected exactly one staff inventory persistence block to patch; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$migration$;

-- Preserve the trusted provisioning boundary explicitly.
revoke all on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)
  to service_role;
