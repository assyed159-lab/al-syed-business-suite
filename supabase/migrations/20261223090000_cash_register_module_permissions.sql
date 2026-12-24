-- Cash Register module permissions: separate request-in/out and approve/reject actions.
-- Patch existing trusted RPCs in place to preserve the ledger's atomic/idempotent behavior.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.create_cash_register_request(uuid,uuid,text,numeric,text,text)'::regprocedure
  ) into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,p_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,p_branch_id,''cash_register'',case when p_transaction_type=''cash_in'' then ''request_cash_in'' else ''request_cash_out'' end,''create'') then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one cash request permission guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Cash Register request permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one cash request permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef(
    'public.review_cash_register_request(uuid,uuid,text,text)'::regprocedure
  ) into v_definition;
  v_old := 'if not public.is_business_admin(p_business_id) then';
  v_new := 'if not exists (select 1 from public.cash_register_transactions c where c.id=p_request_id and c.business_id=p_business_id and public.has_branch_module_access(p_business_id,c.branch_id,''cash_register'',case when p_status=''approved'' then ''approve'' else ''reject'' end,null)) then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one cash review permission guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Only a business admin can review cash movements'';';
  v_new := 'raise exception ''Cash Register review permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one cash review permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  -- Extend the service-role-only staff assignment RPC with literal boolean cash grants.
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb;';
  v_new := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_cash_register jsonb;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff permission declaration; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''cash_register'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one top-level staff permission allow-list; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''sales'',''{}''::jsonb)) e where e.key not in (''create'',''discount'',''create_return'',''confirm_refund_payout'',''create_exchange'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Sales permission''; end if;';
  v_new := v_old || E'\n if jsonb_typeof(p_permissions->''cash_register'') is not null and jsonb_typeof(p_permissions->''cash_register'')<>''object'' then raise exception ''Cash Register permissions must be an object''; end if;\n if exists(select 1 from jsonb_each(coalesce(p_permissions->''cash_register'',''{}''::jsonb)) e where e.key not in (''view'',''request_cash_in'',''request_cash_out'',''approve'',''reject'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Cash Register permission''; end if;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Sales validation block; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := E'  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n insert into public.branch_memberships';
  v_new := E'  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n if jsonb_typeof(p_permissions->''cash_register'')=''object'' then\n  v_cash_register:=jsonb_build_object(\n   ''view'',coalesce((p_permissions#>>''{cash_register,view}'')::boolean,false),
   ''request_cash_in'',coalesce((p_permissions#>>''{cash_register,request_cash_in}'')::boolean,false),\n   ''request_cash_out'',coalesce((p_permissions#>>''{cash_register,request_cash_out}'')::boolean,false),\n   ''approve'',coalesce((p_permissions#>>''{cash_register,approve}'')::boolean,false),\n   ''reject'',coalesce((p_permissions#>>''{cash_register,reject}'')::boolean,false)\n  );\n  v_permissions:=v_permissions||jsonb_build_object(''cash_register'',v_cash_register);\n end if;\n insert into public.branch_memberships';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Sales persistence block; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
end;
$migration$;

-- Staff can retrieve only their own active branch permissions for UI affordances.
create or replace function public.get_current_branch_permissions(
  p_business_id uuid,
  p_branch_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(bm.permissions, '{}'::jsonb)
  from public.branch_memberships bm
  join public.branches b
    on b.id = bm.branch_id
   and b.business_id = bm.business_id
  where bm.business_id = p_business_id
    and bm.branch_id = p_branch_id
    and bm.user_id = (select auth.uid())
    and bm.is_active = true
    and b.is_active = true
  limit 1;
$function$;

revoke all on function public.get_current_branch_permissions(uuid,uuid) from public, anon;
grant execute on function public.get_current_branch_permissions(uuid,uuid) to authenticated;
-- Cash Register module permissions: separate request-in/out and approve/reject actions.
-- Patch existing trusted RPCs in place to preserve the ledger's atomic/idempotent behavior.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.create_cash_register_request(uuid,uuid,text,numeric,text,text)'::regprocedure
  ) into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,p_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,p_branch_id,''cash_register'',case when p_transaction_type=''cash_in'' then ''request_cash_in'' else ''request_cash_out'' end,''create'') then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one cash request permission guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Cash Register request permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one cash request permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef(
    'public.review_cash_register_request(uuid,uuid,text,text)'::regprocedure
  ) into v_definition;
  v_old := 'if not public.is_business_admin(p_business_id) then';
  v_new := 'if not exists (select 1 from public.cash_register_transactions c where c.id=p_request_id and c.business_id=p_business_id and public.has_branch_module_access(p_business_id,c.branch_id,''cash_register'',case when p_status=''approved'' then ''approve'' else ''reject'' end,null)) then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one cash review permission guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Only a business admin can review cash movements'';';
  v_new := 'raise exception ''Cash Register review permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one cash review permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  -- Extend the service-role-only staff assignment RPC with literal boolean cash grants.
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb;';
  v_new := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_cash_register jsonb;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one staff permission declaration; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''cash_register'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one top-level staff permission allow-list; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''sales'',''{}''::jsonb)) e where e.key not in (''create'',''discount'',''create_return'',''confirm_refund_payout'',''create_exchange'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Sales permission''; end if;';
  v_new := v_old || E'\n if jsonb_typeof(p_permissions->''cash_register'') is not null and jsonb_typeof(p_permissions->''cash_register'')<>''object'' then raise exception ''Cash Register permissions must be an object''; end if;\n if exists(select 1 from jsonb_each(coalesce(p_permissions->''cash_register'',''{}''::jsonb)) e where e.key not in (''view'',''request_cash_in'',''request_cash_out'',''approve'',''reject'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Cash Register permission''; end if;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Sales validation block; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := E'  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n insert into public.branch_memberships';
  v_new := E'  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n if jsonb_typeof(p_permissions->''cash_register'')=''object'' then\n  v_cash_register:=jsonb_build_object(\n   ''view'',coalesce((p_permissions#>>''{cash_register,view}'')::boolean,false),
   ''request_cash_in'',coalesce((p_permissions#>>''{cash_register,request_cash_in}'')::boolean,false),\n   ''request_cash_out'',coalesce((p_permissions#>>''{cash_register,request_cash_out}'')::boolean,false),\n   ''approve'',coalesce((p_permissions#>>''{cash_register,approve}'')::boolean,false),\n   ''reject'',coalesce((p_permissions#>>''{cash_register,reject}'')::boolean,false)\n  );\n  v_permissions:=v_permissions||jsonb_build_object(''cash_register'',v_cash_register);\n end if;\n insert into public.branch_memberships';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Sales persistence block; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
end;
$migration$;

-- Staff can retrieve only their own active branch permissions for UI affordances.
create or replace function public.get_current_branch_permissions(
  p_business_id uuid,
  p_branch_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(bm.permissions, '{}'::jsonb)
  from public.branch_memberships bm
  join public.branches b
    on b.id = bm.branch_id
   and b.business_id = bm.business_id
  where bm.business_id = p_business_id
    and bm.branch_id = p_branch_id
    and bm.user_id = (select auth.uid())
    and bm.is_active = true
    and b.is_active = true
  limit 1;
$function$;

revoke all on function public.get_current_branch_permissions(uuid,uuid) from public, anon;
grant execute on function public.get_current_branch_permissions(uuid,uuid) to authenticated;