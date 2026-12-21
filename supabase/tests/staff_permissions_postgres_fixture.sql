-- Minimal disposable Supabase-like schema for executing the staff permission migration.
-- No production data or secrets are used.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin;

create schema auth;
create function auth.uid()
returns uuid
language sql stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;

create function auth.role()
returns text
language sql stable
as $function$
  select nullif(current_setting('request.jwt.claim.role', true), '');
$function$;

create table public.businesses (
  id uuid primary key
);

create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  user_id uuid not null,
  role text not null,
  created_at timestamptz not null default now(),
  constraint business_members_business_user_unique unique (business_id,user_id)
);

create table public.branches (
  id uuid primary key,
  business_id uuid not null references public.businesses(id),
  name text not null,
  is_active boolean not null default true,
  constraint branches_id_business_id_unique unique (id,business_id)
);

create table public.branch_memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  branch_id uuid not null,
  user_id uuid not null,
  role text not null default 'staff',
  permissions jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint branch_memberships_branch_user_unique unique (branch_id,user_id)
);
alter table public.branch_memberships enable row level security;
grant all on table public.branch_memberships to authenticated;
create policy "Business admins can create branch assignments"
  on public.branch_memberships for insert to authenticated with check (true);
create policy "Business admins can update branch assignments"
  on public.branch_memberships for update to authenticated using (true) with check (true);
create policy "Business admins can delete branch assignments"
  on public.branch_memberships for delete to authenticated using (true);

create function public.is_business_admin(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.business_members bm
    where bm.business_id = p_business_id
      and bm.user_id = auth.uid()
      and bm.role = 'admin'
  );
$function$;

create function public.has_branch_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_permission text default null
)
returns boolean
language sql stable security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.branches b
    where b.id = p_branch_id and b.business_id = p_business_id
  );
$function$;

alter table public.branches enable row level security;
create policy fixture_branch_access on public.branches for all to authenticated
  using (public.has_branch_access(business_id,id,'view'::text))
  with check (public.has_branch_access(business_id,id,'create'::text));

do $tables$
declare
  v_table text;
begin
  foreach v_table in array array[
    'cash_ledger_entries',
    'cash_register_closings',
    'cash_register_transactions',
    'customer_store_credit_transactions',
    'customer_store_credits',
    'customers',
    'expenses',
    'products',
    'stock_movements',
    'purchase_items',
    'purchases',
    'sale_items',
    'sale_payments',
    'sales',
    'sales_exchange_items',
    'sales_exchanges',
    'sales_return_items',
    'sales_returns',
    'supplier_payment_allocations',
    'supplier_payment_events',
    'suppliers',
    'voucher_redemptions',
    'vouchers'
  ]
  loop
    execute format(
      'create table public.%I (id uuid primary key default gen_random_uuid(), business_id uuid not null, branch_id uuid not null)',
      v_table
    );
    execute format('alter table public.%I enable row level security', v_table);
    execute format(
      'create policy fixture_branch_access on public.%I for all to authenticated using (public.has_branch_access(business_id,branch_id,''view''::text)) with check (public.has_branch_access(business_id,branch_id,''create''::text))',
      v_table
    );
  end loop;
end;
$tables$;

-- Create the SECURITY DEFINER function signatures that the migration rewrites.
do $functions$
declare
  r record;
  v_sql text;
begin
  for r in
    select * from (values
      ('adjust_inventory_stock',
       'target_business_id uuid,target_branch_id uuid,target_product_id uuid,target_new_quantity numeric,target_reason text,target_movement_type text,target_idempotency_key uuid',
       $body$begin perform public.has_branch_access(target_business_id,target_branch_id,'edit'); end;$body$),
      ('adjust_inventory_stock',
       'target_business_id uuid,target_branch_id uuid,target_product_id uuid,target_expected_quantity numeric,target_new_quantity numeric,target_reason text,target_movement_type text,target_idempotency_key uuid',
       $body$begin perform public.has_branch_access(target_business_id,target_branch_id,'edit'); end;$body$),
      ('archive_inventory_product',
       'p_business_id uuid,p_branch_id uuid,p_product_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'delete'); end;$body$),
      ('close_cash_register_day',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'view'); end;$body$),
      ('commit_customer_payment',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('commit_customer_profile',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); perform public.has_branch_access(p_business_id,p_branch_id,'edit'); end;$body$),
      ('commit_expense',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('commit_pos_sale',
       'p_business_id uuid,p_payload jsonb',
       $body$declare
  v_branch_id uuid := null;
  v_manual_discount numeric := 0;
  v_voucher_code text;
begin
  perform public.has_branch_access(p_business_id,v_branch_id,'create');
  v_manual_discount := coalesce(nullif(p_payload->>'manual_discount', '')::numeric, nullif(p_payload->>'discount', '')::numeric, 0);
  v_voucher_code := nullif(upper(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_payload->>'voucher_code', '')), '[[:space:]]+', '', 'g')), '');
end;$body$),
      ('commit_purchase',
       'p_business_id uuid,p_branch_id uuid,p_idempotency_key uuid,p_payload jsonb',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('commit_sales_exchange',
       'p_business_id uuid,p_branch_id uuid,p_idempotency_key uuid,p_payload jsonb',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('commit_sales_return',
       'p_business_id uuid,p_branch_id uuid,p_idempotency_key uuid,p_payload jsonb',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('commit_supplier_payment',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('confirm_sales_return_refund',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('create_cash_opening_balance',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('create_cash_register_request',
       'p_business_id uuid,p_branch_id uuid,p_transaction_type text',
       $body$declare v_branch_id uuid := p_branch_id;
begin
  perform public.has_branch_access(p_business_id,v_branch_id,'create');
end;$body$),
      ('get_cash_ledger_summary',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'view'); end;$body$),
      ('issue_customer_store_credit',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('redeem_customer_store_credit',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); end;$body$),
      ('save_inventory_product',
       'p_business_id uuid,p_branch_id uuid',
       $body$begin perform public.has_branch_access(p_business_id,p_branch_id,'create'); perform public.has_branch_access(p_business_id,p_branch_id,'edit'); end;$body$)
    ) as definitions(name,args,body)
  loop
    v_sql := format(
      'create or replace function public.%I(%s) returns void language plpgsql security definer set search_path = '''' as $fn$ %s $fn$',
      r.name, r.args, r.body
    );
    execute v_sql;
  end loop;
end;
$functions$;
