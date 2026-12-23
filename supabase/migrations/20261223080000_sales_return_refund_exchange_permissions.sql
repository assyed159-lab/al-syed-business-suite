-- Enforce distinct staff permissions for sales returns, refund payouts and exchanges.
-- Patch trusted RPC definitions in place so accounting/idempotency logic remains intact.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef('public.commit_sales_return(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,v_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,v_branch_id,''sales'',''create_return'',''create'') then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one sales-return permission guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Sales return permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one sales-return permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef('public.confirm_sales_return_refund(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'or not public.has_branch_access(p_business_id,v_branch_id,''create'') then';
  v_new := 'or not public.has_branch_module_access(p_business_id,v_branch_id,''sales'',''confirm_refund_payout'',''create'') then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one refund-payout permission guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch permission required'';';
  v_new := 'raise exception ''Sales refund payout permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one refund-payout permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef('public.commit_sales_exchange(uuid,uuid,jsonb)'::regprocedure)
    into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,v_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,v_branch_id,''sales'',''create_exchange'',''create'') then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one sales-exchange permission guard; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Sales exchange permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one sales-exchange permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  -- Extend the trusted invitation RPC to accept and persist the three new actions.
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;
  v_old := 'e.key not in (''create'',''discount'')';
  v_new := 'e.key not in (''create'',''discount'',''create_return'',''confirm_refund_payout'',''create_exchange'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Sales permission allow-list; found %',v_count; end if;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := '''discount'',coalesce((p_permissions#>>''{sales,discount}'')::boolean,false)';
  v_new := v_old || E',\n   ''create_return'',coalesce((p_permissions#>>''{sales,create_return}'')::boolean,false),\n   ''confirm_refund_payout'',coalesce((p_permissions#>>''{sales,confirm_refund_payout}'')::boolean,false),\n   ''create_exchange'',coalesce((p_permissions#>>''{sales,create_exchange}'')::boolean,false)';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count <> 1 then raise exception 'Expected one Sales permission persistence field; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
end;
$migration$;

revoke all on function public.commit_sales_return(uuid,uuid,jsonb) from public,anon;
revoke all on function public.confirm_sales_return_refund(uuid,uuid,jsonb) from public,anon;
revoke all on function public.commit_sales_exchange(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_sales_return(uuid,uuid,jsonb) to authenticated;
grant execute on function public.confirm_sales_return_refund(uuid,uuid,jsonb) to authenticated;
grant execute on function public.commit_sales_exchange(uuid,uuid,jsonb) to authenticated;
