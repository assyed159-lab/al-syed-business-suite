begin;

-- Materialize safe module grants for legacy branch memberships before the
-- helper stops falling back to ambiguous top-level permissions. Preserve only
-- catalogue viewing and ordinary POS sale creation; never inherit legacy edit
-- into product-price editing or legacy create into manual discounts.
update public.branch_memberships bm
set permissions = coalesce(bm.permissions, '{}'::jsonb) || jsonb_build_object(
  'inventory', jsonb_build_object(
    'view', coalesce(bm.permissions ->> 'view', 'false') = 'true',
    'create', false,
    'edit', false,
    'delete', false,
    'adjust_stock', false
  )
)
where jsonb_typeof(coalesce(bm.permissions, '{}'::jsonb) -> 'inventory') is distinct from 'object';

update public.branch_memberships bm
set permissions = coalesce(bm.permissions, '{}'::jsonb) || jsonb_build_object(
  'sales', jsonb_build_object(
    'create', coalesce(bm.permissions ->> 'create', 'false') = 'true',
    'discount', false,
    'create_return', false,
    'confirm_refund_payout', false,
    'create_exchange', false
  )
)
where jsonb_typeof(coalesce(bm.permissions, '{}'::jsonb) -> 'sales') is distinct from 'object';

-- New modules must default-deny; legacy top-level create grants must not
-- silently become Purchases/Expenses/Payments/Cash Register permissions.
create or replace function public.has_branch_module_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_module text,
  p_action text,
  p_legacy_action text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.is_business_admin(p_business_id)
    or exists (
      select 1
      from public.branches b
      join public.branch_memberships bm
        on bm.branch_id = b.id
       and bm.business_id = b.business_id
      where b.id = p_branch_id
        and b.business_id = p_business_id
        and b.is_active = true
        and bm.user_id = (select auth.uid())
        and bm.is_active = true
        and case
          when p_module in ('inventory','sales','purchases','expenses','supplier_payments','customer_payments','cash_register','reports')
            then jsonb_typeof(bm.permissions -> p_module) = 'object'
              and coalesce(bm.permissions #>> array[p_module,p_action], 'false') = 'true'
          when jsonb_typeof(bm.permissions -> p_module) = 'object'
            then coalesce(bm.permissions #>> array[p_module,p_action], 'false') = 'true'
          else coalesce(
            bm.permissions ->> coalesce(p_legacy_action, p_action),
            'false'
          ) = 'true'
        end
    );
$function$;

revoke all on function public.has_branch_module_access(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.has_branch_module_access(uuid,uuid,text,text,text) to authenticated;

-- Cash Register requires the explicit module view grant. The live table also
-- has a legacy restrictive branch-view policy, so allow either legacy branch view
-- or the new module grant there, while this dedicated restrictive policy keeps
-- cash_register.view mandatory. Add a matching permissive policy so the module
-- grant can authorize reads when legacy branch view is false.
alter table public.cash_register_transactions enable row level security;
drop policy if exists "Cash Register module view permits scoped reads" on public.cash_register_transactions;
create policy "Cash Register module view permits scoped reads"
  on public.cash_register_transactions
  as permissive
  for select
  to authenticated
  using (public.has_branch_module_access(business_id, branch_id, 'cash_register', 'view', null));

drop policy if exists "Branch members can view cash register transactions" on public.cash_register_transactions;
create policy "Branch members can view cash register transactions"
  on public.cash_register_transactions
  as restrictive
  for select
  to authenticated
  using (
    public.has_branch_access(business_id, branch_id, 'view')
    or public.has_branch_module_access(business_id, branch_id, 'cash_register', 'view', null)
  );

drop policy if exists "Cash Register module view required" on public.cash_register_transactions;
create policy "Cash Register module view required"
  on public.cash_register_transactions
  as restrictive
  for select
  to authenticated
  using (public.has_branch_module_access(business_id, branch_id, 'cash_register', 'view', null));

-- Consolidated staff module authorization migration.
-- Applies after Sales create/discount and Sales lifecycle permission migrations.
-- Keeps the staff provisioning RPC's allow-list, validation and persistence in one
-- atomic source rewrite so independent feature migrations cannot conflict.

do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
  v_module text;
begin
  -- Purchase creation and its optional initial supplier payment.
  select pg_catalog.pg_get_functiondef('public.commit_purchase(uuid,uuid,jsonb)'::regprocedure) into v_definition;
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

  -- Expense creation.
  select pg_catalog.pg_get_functiondef('public.commit_expense(uuid,uuid,jsonb)'::regprocedure) into v_definition;
  v_old := 'not public.has_branch_access(p_business_id,v_branch_id,''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id,v_branch_id,''expenses'',''create'',''create'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one expense create guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Expense create permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one expense permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  -- Supplier and customer payment creation.
  select pg_catalog.pg_get_functiondef('public.commit_supplier_payment(uuid,uuid,jsonb)'::regprocedure) into v_definition;
  v_old := 'not public.has_branch_access(p_business_id,v_branch_id,''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id,v_branch_id,''supplier_payments'',''create'',''create'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one supplier payment create guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Supplier payment create permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one supplier payment permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  select pg_catalog.pg_get_functiondef('public.commit_customer_payment(uuid,uuid,jsonb)'::regprocedure) into v_definition;
  v_old := 'not public.has_branch_access(p_business_id,v_branch_id,''create'')';
  v_new := 'not public.has_branch_module_access(p_business_id,v_branch_id,''customer_payments'',''create'',''create'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one customer payment create guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Customer payment create permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one customer payment permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  -- Cash Register request permissions.
  select pg_catalog.pg_get_functiondef('public.create_cash_register_request(uuid,uuid,text,numeric,text,text)'::regprocedure) into v_definition;
  v_old := 'if not public.has_branch_access(p_business_id,p_branch_id,''create'') then';
  v_new := 'if not public.has_branch_module_access(p_business_id,p_branch_id,''cash_register'',case when p_transaction_type=''cash_in'' then ''request_cash_in'' else ''request_cash_out'' end,''create'') then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one cash request permission guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Branch create permission required'';';
  v_new := 'raise exception ''Cash Register request permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one cash request permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  -- Approval and rejection are checked against the branch on the target request.
  select pg_catalog.pg_get_functiondef('public.review_cash_register_request(uuid,uuid,text,text)'::regprocedure) into v_definition;
  v_old := 'if not public.is_business_admin(p_business_id) then';
  v_new := 'if not exists (select 1 from public.cash_register_transactions c where c.id=p_request_id and c.business_id=p_business_id and public.has_branch_module_access(p_business_id,c.branch_id,''cash_register'',case when p_status=''approved'' then ''approve'' else ''reject'' end,null)) then';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one cash review permission guard; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  v_old := 'raise exception ''Only a business admin can review cash movements'';';
  v_new := 'raise exception ''Cash Register review permission required'';';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one cash review permission error; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);

  -- One combined staff-provisioning rewrite for every module permission.
  select pg_catalog.pg_get_functiondef('public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure) into v_definition;

  v_old := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb;';
  v_new := 'declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_module_permissions jsonb; v_module text; v_cash_register jsonb; v_reports jsonb;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one staff provisioning declaration; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''purchases'',''expenses'',''supplier_payments'',''customer_payments'',''cash_register'',''reports'')';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one staff top-level allow-list; found %',v_count; end if;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);

  -- Validate all five Sales actions, four financial modules, Cash Register and Reports.
  v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''sales'',''{}''::jsonb)) e where e.key not in (''create'',''discount'',''create_return'',''confirm_refund_payout'',''create_exchange'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Sales permission''; end if;';
  v_new := 'if jsonb_typeof(p_permissions->''sales'') is not null and jsonb_typeof(p_permissions->''sales'')<>''object'' then raise exception ''Sales permissions must be an object''; end if;' ||
    E'\n if exists(select 1 from jsonb_each(coalesce(p_permissions->''sales'',''{}''::jsonb)) e where e.key not in (''create'',''discount'',''create_return'',''confirm_refund_payout'',''create_exchange'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Sales permission''; end if;' ||
    E'\n foreach v_module in array array[''purchases'',''expenses'',''supplier_payments'',''customer_payments''] loop' ||
    E'\n  if jsonb_typeof(p_permissions->v_module) is not null and jsonb_typeof(p_permissions->v_module)<>''object'' then raise exception ''Financial module permissions must be objects''; end if;' ||
    E'\n  if exists(select 1 from jsonb_each(coalesce(p_permissions->v_module,''{}''::jsonb)) e where e.key not in (''create'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid financial module permission''; end if;' ||
    E'\n end loop;' ||
    E'\n if jsonb_typeof(p_permissions->''cash_register'') is not null and jsonb_typeof(p_permissions->''cash_register'')<>''object'' then raise exception ''Cash Register permissions must be an object''; end if;' ||
    E'\n if exists(select 1 from jsonb_each(coalesce(p_permissions->''cash_register'',''{}''::jsonb)) e where e.key not in (''view'',''request_cash_in'',''request_cash_out'',''approve'',''reject'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Cash Register permission''; end if;' ||
    E'\n if jsonb_typeof(p_permissions->''reports'') is not null and jsonb_typeof(p_permissions->''reports'')<>''object'' then raise exception ''Reports permissions must be an object''; end if;' ||
    E'\n if exists(select 1 from jsonb_each(coalesce(p_permissions->''reports'',''{}''::jsonb)) e where e.key not in (''view'',''export'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Reports permission''; end if;';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count = 1 then
    v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  else
    -- Production may still have the earlier Sales create/discount-only provisioning
    -- function because the Sales lifecycle migration is separately gated. Accept
    -- either known exact definition and upgrade both to the same combined validator.
    v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''sales'',''{}''::jsonb)) e where e.key not in (''create'',''discount'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Sales permission''; end if;';
    v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
    if v_count<>1 then raise exception 'Expected one supported Sales validation block; found %',v_count; end if;
    v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  end if;

  -- Upgrade the trusted staff-provisioning persistence block when production still
  -- has only Sales create/discount fields. If the lifecycle migration ran first,
  -- verify its three additional fields are already present instead.
  if pg_catalog.strpos(v_definition, '''create_return'',coalesce((p_permissions#>>''{sales,create_return}'')::boolean,false)') = 0 then
    v_old := '''discount'',coalesce((p_permissions#>>''{sales,discount}'')::boolean,false)';
    v_new := v_old || E',\n   ''create_return'',coalesce((p_permissions#>>''{sales,create_return}'')::boolean,false),\n   ''confirm_refund_payout'',coalesce((p_permissions#>>''{sales,confirm_refund_payout}'')::boolean,false),\n   ''create_exchange'',coalesce((p_permissions#>>''{sales,create_exchange}'')::boolean,false)';
    v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
    if v_count<>1 then raise exception 'Expected one legacy Sales persistence field; found %',v_count; end if;
    v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  else
    if pg_catalog.strpos(v_definition, '''confirm_refund_payout'',coalesce((p_permissions#>>''{sales,confirm_refund_payout}'')::boolean,false)') = 0
       or pg_catalog.strpos(v_definition, '''create_exchange'',coalesce((p_permissions#>>''{sales,create_exchange}'')::boolean,false)') = 0 then
      raise exception 'Sales permission persistence is partially upgraded';
    end if;
  end if;

  v_old := E'  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n insert into public.branch_memberships';
  v_new := E'  v_permissions:=v_permissions||jsonb_build_object(''sales'',v_sales);\n end if;\n foreach v_module in array array[''purchases'',''expenses'',''supplier_payments'',''customer_payments''] loop\n  if jsonb_typeof(p_permissions->v_module)=''object'' then\n   v_module_permissions:=jsonb_build_object(''create'',coalesce((p_permissions->v_module->>''create'')::boolean,false));\n   v_permissions:=v_permissions||jsonb_build_object(v_module,v_module_permissions);\n  end if;\n end loop;\n if jsonb_typeof(p_permissions->''cash_register'')=''object'' then\n  v_cash_register:=jsonb_build_object(\n   ''view'',coalesce((p_permissions#>>''{cash_register,view}'')::boolean,false),\n   ''request_cash_in'',coalesce((p_permissions#>>''{cash_register,request_cash_in}'')::boolean,false),\n   ''request_cash_out'',coalesce((p_permissions#>>''{cash_register,request_cash_out}'')::boolean,false),\n   ''approve'',coalesce((p_permissions#>>''{cash_register,approve}'')::boolean,false),\n   ''reject'',coalesce((p_permissions#>>''{cash_register,reject}'')::boolean,false)\n  );\n  v_permissions:=v_permissions||jsonb_build_object(''cash_register'',v_cash_register);\n end if;\n if jsonb_typeof(p_permissions->''reports'')=''object'' then\n  v_reports:=jsonb_build_object(\n   ''view'',coalesce((p_permissions#>>''{reports,view}'')::boolean,false),\n   ''export'',coalesce((p_permissions#>>''{reports,export}'')::boolean,false)\n  );\n  v_permissions:=v_permissions||jsonb_build_object(''reports'',v_reports);\n end if;\n insert into public.branch_memberships';
  v_count := (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_old,'')))/pg_catalog.length(v_old);
  if v_count<>1 then raise exception 'Expected one Sales persistence block; found %',v_count; end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
end;
$migration$;

-- Branch-scoped permission lookup used only for staff UI affordances.
create or replace function public.get_current_branch_permissions(p_business_id uuid,p_branch_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(bm.permissions, '{}'::jsonb)
  from public.branch_memberships bm
  join public.branches b on b.id=bm.branch_id and b.business_id=bm.business_id
  where bm.business_id=p_business_id
    and bm.branch_id=p_branch_id
    and bm.user_id=(select auth.uid())
    and bm.is_active=true
    and b.is_active=true
  limit 1;
$function$;

revoke all on function public.get_current_branch_permissions(uuid,uuid) from public,anon;
grant execute on function public.get_current_branch_permissions(uuid,uuid) to authenticated;

revoke all on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) to service_role;

commit;
