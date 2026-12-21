-- Module-scoped staff permissions.
-- This migration is additive to the existing branch membership model. It keeps
-- business admins unchanged and makes branch staff grants explicit per module/action.

create or replace function public.has_branch_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_permission text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.branches b
    where b.id = p_branch_id
      and b.business_id = p_business_id
      and (
        public.is_business_admin(p_business_id)
        or (
          b.is_active = true
          and exists (
            select 1
            from public.branch_memberships bm
            where bm.business_id = p_business_id
              and bm.branch_id = p_branch_id
              and bm.user_id = auth.uid()
              and bm.is_active = true
              and (
                p_permission is null
                or case
                  when position('.' in p_permission) > 0 then
                    coalesce(bm.permissions #>> string_to_array(p_permission, '.'), 'false') = 'true'
                  else
                    false
                end
              )
          )
        )
      )
  );
$function$;

revoke all on function public.has_branch_access(uuid,uuid,text) from public, anon;
grant execute on function public.has_branch_access(uuid,uuid,text) to authenticated;

create or replace function public.assign_branch_staff_membership(
  p_business_id uuid,
  p_branch_id uuid,
  p_user_id uuid,
  p_role text,
  p_permissions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_membership_id uuid;
  v_module record;
  v_action record;
  v_allowed jsonb := '{
    "dashboard":["view"],
    "sales":["view","create","edit","delete","discount","create_return","confirm_refund_payout","create_exchange"],
    "inventory":["view","create","edit","delete","adjust_stock"],
    "purchases":["view","create"],
    "customers":["view","create","edit","collect_payment","issue_store_credit","redeem_store_credit"],
    "suppliers":["view","create","edit","delete","record_supplier_payment"],
    "expenses":["view","create"],
    "cash_register":["view","opening_balance","close_day","request_cash_in","request_cash_out"],
    "invoices":["view","share"],
    "vouchers":["view","create","edit","delete","redeem"],
    "reports":["view","export"],
    "branches":["view"]
  }'::jsonb;
  v_permissions jsonb;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Service role required for staff membership provisioning';
  end if;
  if p_business_id is null or p_branch_id is null or p_user_id is null then
    raise exception 'Business, branch and user are required';
  end if;
  if p_role not in ('admin','manager','staff') then
    raise exception 'Invalid branch role';
  end if;
  if coalesce(jsonb_typeof(p_permissions),'') <> 'object' then
    raise exception 'Permissions must be a JSON object';
  end if;

  if coalesce(p_permissions #>> '{branches,view}', 'false') <> 'true' then
    raise exception 'Branch view permission is required for staff access';
  end if;

  for v_module in select key, value from jsonb_each(p_permissions)
  loop
    if not (v_allowed ? v_module.key) or jsonb_typeof(v_module.value) <> 'object' then
      raise exception 'Unknown permission module or invalid module permissions: %', v_module.key;
    end if;
    for v_action in select key, value from jsonb_each(v_module.value)
    loop
      if not ((v_allowed -> v_module.key) ? v_action.key)
         or jsonb_typeof(v_action.value) <> 'boolean' then
        raise exception 'Unknown permission action or non-boolean grant: %.%', v_module.key, v_action.key;
      end if;
    end loop;
  end loop;

  if not exists (
    select 1 from public.branches b
    where b.id=p_branch_id and b.business_id=p_business_id and b.is_active=true
  ) then
    raise exception 'Active branch not found in this business';
  end if;

  insert into public.business_members(business_id,user_id,role)
  values(p_business_id,p_user_id,'staff')
  on conflict(business_id,user_id)
  do update set role='staff'
  where public.business_members.role='staff'
  returning id into v_membership_id;

  if v_membership_id is null then
    raise exception 'This user already has an administrator membership; staff provisioning was refused';
  end if;

  v_permissions := p_permissions;

  insert into public.branch_memberships(
    business_id,branch_id,user_id,role,permissions,is_active,updated_at
  ) values (
    p_business_id,p_branch_id,p_user_id,p_role,v_permissions,true,now()
  )
  on conflict(branch_id,user_id)
  do update set
    business_id=excluded.business_id,
    role=excluded.role,
    permissions=excluded.permissions,
    is_active=true,
    updated_at=now();

  return jsonb_build_object(
    'success',true,
    'business_id',p_business_id,
    'branch_id',p_branch_id,
    'user_id',p_user_id,
    'business_role','staff',
    'branch_role',p_role,
    'permissions',v_permissions
  );
end;
$function$;

revoke all on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) to service_role;


-- Update an existing staff assignment through an admin-checked RPC rather than
-- allowing the browser to upsert arbitrary business/branch/user combinations.
create or replace function public.update_branch_staff_membership(
  p_business_id uuid,
  p_branch_id uuid,
  p_user_id uuid,
  p_role text,
  p_permissions jsonb,
  p_is_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_allowed jsonb := '{
    "dashboard":["view"],
    "sales":["view","create","edit","delete","discount","create_return","confirm_refund_payout","create_exchange"],
    "purchases":["view","create"],
    "inventory":["view","create","edit","delete","adjust_stock"],
    "customers":["view","create","edit","collect_payment","issue_store_credit","redeem_store_credit"],
    "suppliers":["view","create","edit","delete","record_supplier_payment"],
    "expenses":["view","create"],
    "cash_register":["view","opening_balance","close_day","request_cash_in","request_cash_out"],
    "invoices":["view","share"],
    "vouchers":["view","create","edit","delete","redeem"],
    "reports":["view","export"],
    "branches":["view"]
  }'::jsonb;
  v_module record;
  v_action record;
  v_rows integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business admin can update staff permissions';
  end if;
  if p_business_id is null or p_branch_id is null or p_user_id is null
     or p_is_active is null then
    raise exception 'Business, branch, user and active status are required';
  end if;
  if p_role not in ('admin','manager','staff') then
    raise exception 'Invalid branch role';
  end if;
  if coalesce(jsonb_typeof(p_permissions),'') <> 'object' then
    raise exception 'Permissions must be a JSON object';
  end if;

  if coalesce(p_permissions #>> '{branches,view}', 'false') <> 'true' then
    raise exception 'Branch view permission is required for staff access';
  end if;

  for v_module in select key, value from jsonb_each(p_permissions)
  loop
    if not (v_allowed ? v_module.key) or jsonb_typeof(v_module.value) <> 'object' then
      raise exception 'Unknown permission module or invalid module permissions: %', v_module.key;
    end if;
    for v_action in select key, value from jsonb_each(v_module.value)
    loop
      if not ((v_allowed -> v_module.key) ? v_action.key)
         or jsonb_typeof(v_action.value) <> 'boolean' then
        raise exception 'Unknown permission action or non-boolean grant: %.%', v_module.key, v_action.key;
      end if;
    end loop;
  end loop;

  if not exists (
    select 1 from public.branches b
    where b.id=p_branch_id and b.business_id=p_business_id
  ) then
    raise exception 'Branch does not belong to this business';
  end if;
  if not exists (
    select 1 from public.business_members bm
    where bm.business_id=p_business_id and bm.user_id=p_user_id and bm.role='staff'
  ) then
    raise exception 'Only an existing staff account can be updated here';
  end if;

  update public.branch_memberships
  set role=p_role,
      permissions=p_permissions,
      is_active=p_is_active,
      updated_at=pg_catalog.now()
  where business_id=p_business_id
    and branch_id=p_branch_id
    and user_id=p_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Existing branch staff assignment was not found';
  end if;

  return jsonb_build_object(
    'success',true,'business_id',p_business_id,'branch_id',p_branch_id,
    'user_id',p_user_id,'role',p_role,'permissions',p_permissions,
    'is_active',p_is_active
  );
end;
$function$;

revoke all on function public.update_branch_staff_membership(uuid,uuid,uuid,text,jsonb,boolean) from public,anon;
grant execute on function public.update_branch_staff_membership(uuid,uuid,uuid,text,jsonb,boolean) to authenticated;

-- All branch membership writes must pass the validated security-definer RPCs.
-- Keep SELECT available for the admin editor and a user's own active-branch lookup.
drop policy if exists "Business admins can create branch assignments" on public.branch_memberships;
drop policy if exists "Business admins can delete branch assignments" on public.branch_memberships;
drop policy if exists "Business admins can update branch assignments" on public.branch_memberships;
revoke insert, update, delete on table public.branch_memberships from public, anon, authenticated;

do $membership_write_guard$
begin
  if has_table_privilege('authenticated','public.branch_memberships','INSERT')
     or has_table_privilege('authenticated','public.branch_memberships','UPDATE')
     or has_table_privilege('authenticated','public.branch_memberships','DELETE') then
    raise exception 'Authenticated users still have direct branch membership write privileges';
  end if;
end;
$membership_write_guard$;

-- Re-scope existing table RLS policies from generic verbs to module-specific grants.
do $policy_migration$
declare
  r record;
  v_module text;
  v_using text;
  v_check text;
  v_sql text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname='public'
      and (coalesce(qual,'') ilike '%has_branch_access%'
        or coalesce(with_check,'') ilike '%has_branch_access%')
  loop
    v_module := case r.tablename
      when 'branches' then 'branches'
      when 'cash_ledger_entries' then 'cash_register'
      when 'cash_register_closings' then 'cash_register'
      when 'cash_register_transactions' then 'cash_register'
      when 'customer_store_credit_transactions' then 'customers'
      when 'customer_store_credits' then 'customers'
      when 'customers' then 'customers'
      when 'expenses' then 'expenses'
      when 'products' then 'inventory'
      when 'stock_movements' then 'inventory'
      when 'purchase_items' then 'purchases'
      when 'purchases' then 'purchases'
      when 'sale_items' then 'sales'
      when 'sale_payments' then 'sales'
      when 'sales' then 'sales'
      when 'sales_exchange_items' then 'sales'
      when 'sales_exchanges' then 'sales'
      when 'sales_return_items' then 'sales'
      when 'sales_returns' then 'sales'
      when 'supplier_payment_allocations' then 'suppliers'
      when 'supplier_payment_events' then 'suppliers'
      when 'suppliers' then 'suppliers'
      when 'voucher_redemptions' then 'vouchers'
      when 'vouchers' then 'vouchers'
      else null
    end;
    if v_module is null then
      raise exception 'No module permission mapping for RLS table %', r.tablename;
    end if;

    v_using := case when r.qual is null then null else r.qual end;
    v_check := case when r.with_check is null then null else r.with_check end;

    if r.tablename='sale_payments' then
      if v_check is not null then
        v_check := replace(v_check, '''create''::text', '''customers.collect_payment''::text');
      end if;
    elsif r.tablename in ('supplier_payment_allocations','supplier_payment_events') then
      if v_check is not null then
        v_check := replace(v_check, '''create''::text', '''suppliers.record_supplier_payment''::text');
      end if;
    end if;

    if v_using is not null then
      v_using := replace(v_using, '''view''::text', quote_literal(v_module||'.view')||'::text');
      v_using := replace(v_using, '''create''::text', quote_literal(v_module||'.create')||'::text');
      v_using := replace(v_using, '''edit''::text', quote_literal(v_module||'.edit')||'::text');
      v_using := replace(v_using, '''delete''::text', quote_literal(v_module||'.delete')||'::text');
    end if;
    if v_check is not null then
      v_check := replace(v_check, '''view''::text', quote_literal(v_module||'.view')||'::text');
      v_check := replace(v_check, '''create''::text', quote_literal(v_module||'.create')||'::text');
      v_check := replace(v_check, '''edit''::text', quote_literal(v_module||'.edit')||'::text');
      v_check := replace(v_check, '''delete''::text', quote_literal(v_module||'.delete')||'::text');
    end if;

    if (coalesce(v_using,'') || ' ' || coalesce(v_check,'')) ~
       'has_branch_access\([^,]+,[[:space:]]*[^,]+,[[:space:]]*''(view|create|edit|delete)''::text\)' then
      raise exception 'Generic branch permission remained in policy %.%', r.tablename, r.policyname;
    end if;

    v_sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if v_using is not null then v_sql := v_sql || format(' using (%s)', v_using); end if;
    if v_check is not null then v_sql := v_sql || format(' with check (%s)', v_check); end if;
    execute v_sql;
  end loop;
end;
$policy_migration$;

-- Voucher rows support direct REST CRUD, so add action-scoped policies while
-- preserving the existing business-admin ALL policy.
drop policy if exists "Branch staff can create vouchers" on public.vouchers;
create policy "Branch staff can create vouchers"
on public.vouchers for insert to authenticated
with check (public.has_branch_access(business_id, branch_id, 'vouchers.create'));

drop policy if exists "Branch staff can edit vouchers" on public.vouchers;
create policy "Branch staff can edit vouchers"
on public.vouchers for update to authenticated
using (public.has_branch_access(business_id, branch_id, 'vouchers.edit'))
with check (public.has_branch_access(business_id, branch_id, 'vouchers.edit'));

drop policy if exists "Branch staff can delete vouchers" on public.vouchers;
create policy "Branch staff can delete vouchers"
on public.vouchers for delete to authenticated
using (public.has_branch_access(business_id, branch_id, 'vouchers.delete'));

-- Scope SECURITY DEFINER transaction RPCs to the exact module/action they mutate.
do $rpc_migration$
declare
  r record;
  v_definition text;
  v_module text;
  v_from text;
  v_to text;
  v_expected_permissions text[];
  v_expected text;
begin
  for r in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and p.proname in (
        'adjust_inventory_stock','archive_inventory_product','close_cash_register_day',
        'commit_customer_payment','commit_customer_profile','commit_expense',
        'commit_pos_sale','commit_purchase','commit_sales_exchange','commit_sales_return',
        'commit_supplier_payment','confirm_sales_return_refund','create_cash_opening_balance',
        'create_cash_register_request','get_cash_ledger_summary',
        'issue_customer_store_credit','redeem_customer_store_credit','save_inventory_product'
      )
  loop
    v_definition := pg_get_functiondef(r.oid);

    case r.proname
      when 'adjust_inventory_stock' then
        v_definition := regexp_replace(v_definition,
          'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''edit''\)',
          $replace$has_branch_access(\1,\2,'inventory.adjust_stock')$replace$, 'g');
      when 'archive_inventory_product' then v_module := 'inventory';
      when 'close_cash_register_day' then v_module := 'cash_register';
      when 'commit_customer_payment' then v_module := 'customers';
      when 'commit_customer_profile' then v_module := 'customers';
      when 'commit_expense' then v_module := 'expenses';
      when 'commit_pos_sale' then v_module := 'sales';
      when 'commit_purchase' then v_module := 'purchases';
      when 'commit_sales_exchange' then v_module := 'sales';
      when 'commit_sales_return' then v_module := 'sales';
      when 'commit_supplier_payment' then v_module := 'suppliers';
      when 'confirm_sales_return_refund' then v_module := 'sales';
      when 'create_cash_opening_balance' then v_module := 'cash_register';
      when 'create_cash_register_request' then v_module := 'cash_register';
      when 'get_cash_ledger_summary' then v_module := 'cash_register';
      when 'issue_customer_store_credit' then v_module := 'customers';
      when 'redeem_customer_store_credit' then v_module := 'customers';
      when 'save_inventory_product' then v_module := 'inventory';
      else v_module := null;
    end case;

    if r.proname='archive_inventory_product' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''delete''\)',
        $replace$has_branch_access(\1,\2,'inventory.delete')$replace$, 'g');
    elsif r.proname='close_cash_register_day' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''view''\)',
        $replace$has_branch_access(\1,\2,'cash_register.close_day')$replace$, 'g');
    elsif r.proname='commit_customer_payment' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'customers.collect_payment')$replace$, 'g');
    elsif r.proname='commit_customer_profile' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'customers.create')$replace$, 'g');
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''edit''\)',
        $replace$has_branch_access(\1,\2,'customers.edit')$replace$, 'g');
    elsif r.proname='commit_expense' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'expenses.create')$replace$, 'g');
    elsif r.proname='commit_pos_sale' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'sales.create')$replace$, 'g');

      v_definition := replace(
        v_definition,
        $old$  v_manual_discount := coalesce(nullif(p_payload->>'manual_discount', '')::numeric, nullif(p_payload->>'discount', '')::numeric, 0);$old$,
        $new$  v_manual_discount := coalesce(nullif(p_payload->>'manual_discount', '')::numeric, nullif(p_payload->>'discount', '')::numeric, 0);
  if v_manual_discount > 0 and not public.has_branch_access(p_business_id,v_branch_id,'sales.discount') then
    raise exception 'Sales discount permission required';
  end if;$new$
      );
      v_definition := replace(
        v_definition,
        $old$  v_voucher_code := nullif(upper(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_payload->>'voucher_code', '')), '[[:space:]]+', '', 'g')), '');$old$,
        $new$  v_voucher_code := nullif(upper(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_payload->>'voucher_code', '')), '[[:space:]]+', '', 'g')), '');
  if v_voucher_code is not null and (not public.has_branch_access(p_business_id,v_branch_id,'vouchers.view') or not public.has_branch_access(p_business_id,v_branch_id,'vouchers.redeem')) then
    raise exception 'Voucher redemption permission required';
  end if;$new$
      );
      if position('Sales discount permission required' in v_definition)=0
         or position('Voucher redemption permission required' in v_definition)=0 then
        raise exception 'Could not install POS discount and voucher permission checks';
      end if;
    elsif r.proname='commit_purchase' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'purchases.create')$replace$, 'g');
    elsif r.proname='commit_sales_exchange' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'sales.create_exchange')$replace$, 'g');
    elsif r.proname='commit_sales_return' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'sales.create_return')$replace$, 'g');
    elsif r.proname='commit_supplier_payment' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'suppliers.record_supplier_payment')$replace$, 'g');
    elsif r.proname='confirm_sales_return_refund' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'sales.confirm_refund_payout')$replace$, 'g');
    elsif r.proname='create_cash_opening_balance' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'cash_register.opening_balance')$replace$, 'g');
    elsif r.proname='create_cash_register_request' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,case when p_transaction_type='cash_in' then 'cash_register.request_cash_in' else 'cash_register.request_cash_out' end)$replace$, 'g');
    elsif r.proname='get_cash_ledger_summary' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''view''\)',
        $replace$has_branch_access(\1,\2,'cash_register.view')$replace$, 'g');
    elsif r.proname='issue_customer_store_credit' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'customers.issue_store_credit')$replace$, 'g');
    elsif r.proname='redeem_customer_store_credit' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'customers.redeem_store_credit')$replace$, 'g');
    elsif r.proname='save_inventory_product' then
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''create''\)',
        $replace$has_branch_access(\1,\2,'inventory.create')$replace$, 'g');
      v_definition := regexp_replace(v_definition,
        'has_branch_access\(([^,]+),[[:space:]]*([^,]+),[[:space:]]*''edit''\)',
        $replace$has_branch_access(\1,\2,'inventory.edit')$replace$, 'g');
    end if;

    v_expected_permissions := case r.proname
      when 'adjust_inventory_stock' then array['inventory.adjust_stock']
      when 'archive_inventory_product' then array['inventory.delete']
      when 'close_cash_register_day' then array['cash_register.close_day']
      when 'commit_customer_payment' then array['customers.collect_payment']
      when 'commit_customer_profile' then array['customers.create','customers.edit']
      when 'commit_expense' then array['expenses.create']
      when 'commit_pos_sale' then array['sales.create','sales.discount','vouchers.view','vouchers.redeem']
      when 'commit_purchase' then array['purchases.create']
      when 'commit_sales_exchange' then array['sales.create_exchange']
      when 'commit_sales_return' then array['sales.create_return']
      when 'commit_supplier_payment' then array['suppliers.record_supplier_payment']
      when 'confirm_sales_return_refund' then array['sales.confirm_refund_payout']
      when 'create_cash_opening_balance' then array['cash_register.opening_balance']
      when 'create_cash_register_request' then array['cash_register.request_cash_in','cash_register.request_cash_out']
      when 'get_cash_ledger_summary' then array['cash_register.view']
      when 'issue_customer_store_credit' then array['customers.issue_store_credit']
      when 'redeem_customer_store_credit' then array['customers.redeem_store_credit']
      when 'save_inventory_product' then array['inventory.create','inventory.edit']
      else array[]::text[]
    end;

    foreach v_expected in array v_expected_permissions loop
      if position(v_expected in v_definition)=0 then
        raise exception 'Expected permission check % was not installed in function %', v_expected, r.proname;
      end if;
    end loop;

    if v_definition ~ 'has_branch_access\([^,]+,[[:space:]]*[^,]+,[[:space:]]*''(view|create|edit|delete)''\)' then
      raise exception 'Generic branch permission remained in function %', r.proname;
    end if;

    if r.proname='commit_pos_sale'
       and position('Voucher redemption permission required' in v_definition)=0 then
      raise exception 'Voucher redemption permission check was not installed in commit_pos_sale';
    end if;

    execute v_definition;
  end loop;
end;
$rpc_migration$;
