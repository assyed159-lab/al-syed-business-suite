begin;

-- Voucher management is a branch-scoped staff capability. Keep the business-admin
-- bypass, but do not let legacy branch create/edit/delete flags grant voucher powers.
drop policy if exists "Branch members can view vouchers" on public.vouchers;
drop policy if exists "Business admins can manage vouchers" on public.vouchers;
drop policy if exists "Voucher module view permits scoped reads" on public.vouchers;
drop policy if exists "Voucher module create permits inserts" on public.vouchers;
drop policy if exists "Voucher module edit permits updates" on public.vouchers;
drop policy if exists "Voucher module delete permits deletes" on public.vouchers;

create policy "Voucher module view permits scoped reads"
  on public.vouchers for select to authenticated
  using (
    public.is_business_admin(business_id)
    or public.has_branch_module_access(business_id, branch_id, 'vouchers', 'view', null)
  );

create policy "Voucher module create permits inserts"
  on public.vouchers for insert to authenticated
  with check (
    public.is_business_admin(business_id)
    or public.has_branch_module_access(business_id, branch_id, 'vouchers', 'create', null)
  );

create policy "Voucher module edit permits updates"
  on public.vouchers for update to authenticated
  using (
    public.is_business_admin(business_id)
    or public.has_branch_module_access(business_id, branch_id, 'vouchers', 'edit', null)
  )
  with check (
    public.is_business_admin(business_id)
    or public.has_branch_module_access(business_id, branch_id, 'vouchers', 'edit', null)
  );

create policy "Voucher module delete permits deletes"
  on public.vouchers for delete to authenticated
  using (
    public.is_business_admin(business_id)
    or public.has_branch_module_access(business_id, branch_id, 'vouchers', 'delete', null)
  );

-- Redemption history is part of the Vouchers view capability, not generic branch view.
drop policy if exists "Branch members can view voucher redemptions" on public.voucher_redemptions;
drop policy if exists "Voucher module view permits redemption history reads" on public.voucher_redemptions;
create policy "Voucher module view permits redemption history reads"
  on public.voucher_redemptions for select to authenticated
  using (
    public.is_business_admin(business_id)
    or public.has_branch_module_access(business_id, branch_id, 'vouchers', 'view', null)
  );

-- Redemption is a distinct privilege from making a sale. A staff member must
-- have both sales.create and vouchers.redeem when the POS payload contains a code.
do $voucher_redemption_guard$
declare
  v_definition text;
  v_old text := 'if v_voucher_code is not null then';
  v_new text := 'if v_voucher_code is not null then' || E'
    if not public.has_branch_module_access(p_business_id, v_branch_id, ''vouchers'', ''redeem'', null) then
      raise exception ''Voucher redeem permission required'';
    end if;';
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
    raise exception 'Expected exactly one voucher redemption block in commit_pos_sale; found %', v_count;
  end if;

  execute pg_catalog.replace(v_definition, v_old, v_new);
end;
$voucher_redemption_guard$;

-- Extend the trusted staff provisioning RPC with a strict voucher action allow-list.
do $voucher_staff_permissions$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'v_reports jsonb;';
  v_new := 'v_reports jsonb; v_vouchers jsonb;';
  v_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))
  ) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected one reports provisioning declaration; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''purchases'',''expenses'',''supplier_payments'',''customer_payments'',''cash_register'',''reports'')';
  v_new := 'e.key not in (''view'',''create'',''edit'',''delete'',''inventory'',''sales'',''purchases'',''expenses'',''supplier_payments'',''customer_payments'',''cash_register'',''reports'',''vouchers'')';
  v_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))
  ) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected one staff top-level allow-list; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := 'if exists(select 1 from jsonb_each(coalesce(p_permissions->''reports'',''{}''::jsonb)) e where e.key not in (''view'',''export'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Reports permission''; end if;';
  v_new := v_old || E'
  if jsonb_typeof(p_permissions->''vouchers'') is not null and jsonb_typeof(p_permissions->''vouchers'')<>''object'' then raise exception ''Voucher permissions must be an object''; end if;
  if exists(select 1 from jsonb_each(coalesce(p_permissions->''vouchers'',''{}''::jsonb)) e where e.key not in (''view'',''create'',''edit'',''delete'',''redeem'') or jsonb_typeof(e.value)<>''boolean'') then raise exception ''Invalid Voucher permission''; end if;';
  v_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))
  ) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected one Reports permission validation block; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := E'  v_permissions:=v_permissions||jsonb_build_object(''reports'',v_reports);\n end if;\n insert into public.branch_memberships';
  v_new := E'  v_permissions:=v_permissions||jsonb_build_object(''reports'',v_reports);\n end if;\n if jsonb_typeof(p_permissions->''vouchers'')=''object'' then\n  v_vouchers:=jsonb_build_object(\n   ''view'',coalesce((p_permissions#>>''{vouchers,view}'')::boolean,false),\n   ''create'',coalesce((p_permissions#>>''{vouchers,create}'')::boolean,false),\n   ''edit'',coalesce((p_permissions#>>''{vouchers,edit}'')::boolean,false),\n   ''delete'',coalesce((p_permissions#>>''{vouchers,delete}'')::boolean,false),\n   ''redeem'',coalesce((p_permissions#>>''{vouchers,redeem}'')::boolean,false)\n  );\n  v_permissions:=v_permissions||jsonb_build_object(''vouchers'',v_vouchers);\n end if;\n insert into public.branch_memberships';
  v_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))
  ) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected one Reports permission persistence block; found %', v_count;
  end if;

  execute pg_catalog.replace(v_definition, v_old, v_new);
end;
$voucher_staff_permissions$;

commit;
