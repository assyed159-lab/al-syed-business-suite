-- Enforce explicit create permissions for purchases, expenses and payment events.
-- Patch the deployed RPC definitions in place so accounting/idempotency logic remains intact.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  -- Purchase creation.
  select pg_catalog.pg_get_functiondef('public.commit_purchase(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'not public.has_branch_access(p_business_id, v_branch_id, ''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id, v_branch_id, ''purchases'', ''create'', ''create'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one purchase create guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Purchase create permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one purchase permission error; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'v_remaining := greatest(v_total - v_paid, 0);';
  v_new := v_old || E'\n  if v_paid > 0 and not public.has_branch_module_access(p_business_id, v_branch_id, ''supplier_payments'', ''create'', ''create'') then\n    raise exception ''Supplier payment create permission required'';\n  end if;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one initial purchase payment checkpoint; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  execute v_definition;

  -- Expenses.
  select pg_catalog.pg_get_functiondef('public.commit_expense(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'not public.has_branch_access(p_business_id,v_branch_id,''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id,v_branch_id,''expenses'',''create'',''create'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one expense create guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Expense create permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one expense permission error; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  execute v_definition;

  -- Supplier payments.
  select pg_catalog.pg_get_functiondef('public.commit_supplier_payment(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'not public.has_branch_access(p_business_id,v_branch_id,''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id,v_branch_id,''supplier_payments'',''create'',''create'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one supplier payment create guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Supplier payment create permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one supplier payment permission error; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  execute v_definition;

  -- Customer payments.
  select pg_catalog.pg_get_functiondef('public.commit_customer_payment(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'not public.has_branch_access(p_business_id,v_branch_id,''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id,v_branch_id,''customer_payments'',''create'',''create'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one customer payment create guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Customer payment create permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one customer payment permission error; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  execute v_definition;

  -- Extend trusted staff provisioning with the four financial module grants.
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb;';
  v_new := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_module_permissions jsonb; v_module text;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one staff provisioning declaration; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''purchases'',''expenses'',''supplier_payments'',''customer_payments'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one staff permission allow-list; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''sales'',''{}''::jsonb)) e where e.key not in (''create'',''discount'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Sales permission''; end if;';
  v_new := v_old || E'\n foreach v_module in array array[''purchases'',''expenses'',''supplier_payments'',''customer_payments''] loop\n  if jsonb_typeof(p_permissions->v_module) is not null and jsonb_typeof(p_permissions->v_module)<>''object'' then raise exception ''Financial module permissions must be objects''; end if;\n  if exists(select 1 from jsonb_each(coalesce(p_permissions->v_module,''{}''::jsonb)) e where e.key not in (''create'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid financial module permission''; end if;\n end loop;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one Sales validation block; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);

  v_old := E' end if;\n insert into public.branch_memberships';
  -- Anchor specifically the end of the existing Sales persistence block.
  v_old := E'  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n insert into public.branch_memberships';
  v_new := E'  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n foreach v_module in array array[''purchases'',''expenses'',''supplier_payments'',''customer_payments''] loop\n  if jsonb_typeof(p_permissions->v_module)=''object'' then\n   v_module_permissions:=jsonb_build_object(''create'',coalesce((p_permissions->v_module->>''create'')::boolean,false));\n   v_permissions:=v_permissions||jsonb_build_object(v_module,v_module_permissions);\n  end if;\n end loop;\n insert into public.branch_memberships';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one Sales persistence block; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  execute v_definition;
end;
$migration$;

-- Keep staff membership provisioning service-role-only.
revoke all on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)
  to service_role;
