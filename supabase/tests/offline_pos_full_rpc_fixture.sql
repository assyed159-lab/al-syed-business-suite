-- Disposable schema for applying tax migrations to canonical current-main RPC bodies.
-- Generated functions come from the original RPC definitions, then the intervening
-- mainline hardening migrations are applied below before the tax migrations.
-- This fixture never connects to production.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;

create schema auth;
create or replace function auth.uid()
returns uuid language sql stable
as $auth$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $auth$;
create or replace function auth.role()
returns text language sql stable
as $auth$ select nullif(current_setting('request.jwt.claim.role', true), '') $auth$;

create table public.businesses (id uuid primary key);
create table public.branches (
  id uuid primary key,
  business_id uuid not null references public.businesses(id),
  is_active boolean not null default true
);
create table public.business_admins (
  business_id uuid not null references public.businesses(id),
  user_id uuid not null,
  primary key (business_id, user_id)
);
create table public.business_settings (business_id uuid primary key);
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null, branch_id uuid not null, customer_id uuid,
  invoice_number text, customer_name text, subtotal numeric(14,2), discount numeric(14,2),
  total numeric(14,2), received numeric(14,2), remaining numeric(14,2), change_amount numeric(14,2),
  cost numeric(14,2), profit numeric(14,2), notes text,
  manual_discount numeric(14,2) default 0, voucher_discount numeric(14,2) default 0,
  voucher_code text, loyalty_points_earned integer default 0, payment_method text default 'cash'
);
create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null, sale_id uuid not null, product_id uuid not null,
  product_name text, product_code text, quantity numeric(14,3) not null,
  unit_price numeric(14,2), purchase_price numeric(14,2), discount numeric(14,2),
  line_total numeric(14,2), line_cost numeric(14,2), line_profit numeric(14,2),
  returned_quantity numeric(14,3) not null default 0
);
create table public.products (
  id uuid primary key, business_id uuid not null, branch_id uuid not null,
  name text not null, code text, sale_price numeric(14,2) not null,
  purchase_price numeric(14,2) not null, quantity numeric(14,3) not null,
  is_active boolean not null default true, updated_at timestamptz not null default now()
);
create table public.customers (
  id uuid primary key, business_id uuid not null, branch_id uuid, name text not null,
  phone text, address text, membership text default 'Basic', notes text,
  created_at timestamptz not null default now(),
  loyalty_points integer not null default 0, idempotency_key uuid
);
create table public.vouchers (
  id uuid primary key default gen_random_uuid(), business_id uuid not null, branch_id uuid not null,
  code text not null, discount_type text not null, discount_value numeric(14,2) not null,
  min_purchase numeric(14,2) not null default 0, max_uses integer, used_count integer not null default 0,
  expires_on date, is_active boolean not null default true, updated_at timestamptz not null default now()
);
create table public.voucher_redemptions (
  id uuid primary key default gen_random_uuid(), business_id uuid, branch_id uuid, voucher_id uuid,
  sale_id uuid, customer_id uuid, code text, discount_amount numeric(14,2), redeemed_by uuid
);
create table public.business_transaction_requests (
  id uuid primary key default gen_random_uuid(), business_id uuid not null, operation text not null,
  idempotency_key uuid not null, request_payload jsonb not null, created_by uuid,
  result jsonb, completed_at timestamptz,
  unique (business_id, operation, idempotency_key)
);
create table public.sale_payments (
  id uuid primary key default gen_random_uuid(), business_id uuid not null, sale_id uuid not null,
  entry_type text not null, amount numeric(14,2) not null, payment_method text not null,
  reference text, note text, idempotency_key uuid not null, received_by uuid
);
create table public.cash_ledger_entries (
  id uuid primary key default gen_random_uuid(), business_id uuid not null, branch_id uuid not null,
  entry_type text not null, direction text not null, amount numeric(14,2) not null,
  payment_method text, source_table text, source_id uuid, source_event_id uuid,
  idempotency_key uuid not null, created_by uuid, reference text, party_label text,
  metadata jsonb not null default '{}'::jsonb
);
create table public.sales_returns (
  id uuid primary key default gen_random_uuid(), business_id uuid, branch_id uuid, sale_id uuid,
  invoice_number text, customer_id uuid, customer_name text, amount numeric(14,2),
  applied_to_due numeric(14,2), refund_amount numeric(14,2), refund_method text,
  refund_status text, reason text, restocked boolean, idempotency_key uuid, created_by uuid
);
create table public.sales_return_items (
  id uuid primary key default gen_random_uuid(), business_id uuid, return_id uuid, sale_item_id uuid,
  product_id uuid, product_name text, product_code text, quantity numeric(14,3),
  amount numeric(14,2), cost numeric(14,2), restocked boolean
);
create table public.sales_exchanges (
  id uuid primary key default gen_random_uuid(), business_id uuid, branch_id uuid, sale_id uuid,
  invoice_number text, customer_id uuid, customer_name text, return_value numeric(14,2),
  replacement_value numeric(14,2), payment_received numeric(14,2), payment_method text,
  customer_credit numeric(14,2), old_due numeric(14,2), new_due numeric(14,2),
  reason text, idempotency_key uuid, created_by uuid
);
create table public.sales_exchange_items (
  id uuid primary key default gen_random_uuid(), business_id uuid, exchange_id uuid,
  item_type text, sale_item_id uuid, product_id uuid, product_name text, product_code text,
  quantity numeric(14,3), unit_price numeric(14,2), line_total numeric(14,2), line_cost numeric(14,2)
);
create table public.customer_store_credits (
  id uuid primary key default gen_random_uuid(), business_id uuid, branch_id uuid, customer_id uuid,
  source_sale_id uuid, reference text, original_amount numeric(14,2), remaining numeric(14,2),
  status text, note text, idempotency_key uuid, created_by uuid
);
create table public.customer_store_credit_transactions (
  id uuid primary key default gen_random_uuid(), business_id uuid, credit_id uuid, branch_id uuid,
  customer_id uuid, sale_id uuid, transaction_type text, amount numeric(14,2),
  balance_after numeric(14,2), note text, idempotency_key uuid, created_by uuid
);

create table public.branch_memberships (
  business_id uuid not null,
  branch_id uuid not null,
  user_id uuid not null,
  role text not null,
  permissions jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (branch_id,user_id)
);

create or replace function public.has_branch_access(p_business_id uuid, p_branch_id uuid, p_action text)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.business_admins a
    join public.branches b on b.business_id = a.business_id
    where a.business_id = p_business_id and a.user_id = auth.uid()
      and b.id = p_branch_id and b.is_active
  )
$fn$;

create or replace function public.is_business_admin(p_business_id uuid)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.business_admins a
    where a.business_id=p_business_id and a.user_id=auth.uid()
  )
$fn$;

create or replace function public.has_branch_module_access(
  p_business_id uuid, p_branch_id uuid, p_module text,
  p_action text, p_legacy_action text default null
)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select public.is_business_admin(p_business_id)
    or exists (
      select 1
      from public.branches b
      join public.branch_memberships bm
        on bm.branch_id=b.id and bm.business_id=b.business_id
      where b.id=p_branch_id and b.business_id=p_business_id and b.is_active=true
        and bm.user_id=(select auth.uid()) and bm.is_active=true
        and case
          when p_module in ('purchases','expenses','supplier_payments','customer_payments','cash_register','reports')
            then jsonb_typeof(bm.permissions -> p_module)='object'
              and coalesce(bm.permissions #>> array[p_module,p_action],'false')='true'
          when jsonb_typeof(bm.permissions -> p_module)='object'
            then coalesce(bm.permissions #>> array[p_module,p_action],'false')='true'
          else coalesce(bm.permissions ->> coalesce(p_legacy_action,p_action),'false')='true'
        end
    )
$fn$;

\i supabase/tests/.generated_pos_tax_rpc_functions.sql
\i supabase/migrations/202612200003_cloud_invoice_customer_contact.sql
\i supabase/migrations/202612210007_pos_sale_ledger_payment_link.sql
\i supabase/migrations/202612210023_pos_discount_rounding_allocation_guard.sql
\i supabase/migrations/202612210026_pos_duplicate_cart_product_stock_guard.sql
\i supabase/migrations/202612210027_pos_retry_ledger_evidence_guard.sql
\i supabase/migrations/202612210029_pos_retry_branch_evidence_guard.sql
\i supabase/tests/apply_current_pos_permissions_fixture.sql

create or replace function public.issue_customer_store_credit(
 p_business_id uuid,p_idempotency_key uuid,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true,'action','issue');
end;
$function$;

create or replace function public.redeem_customer_store_credit(
 p_business_id uuid,p_idempotency_key uuid,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true,'action','redeem');
end;
$function$;

create or replace function public.assign_branch_staff_membership(
 p_business_id uuid,p_branch_id uuid,p_user_id uuid,p_role text,p_permissions jsonb
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_membership_id uuid; v_permissions jsonb; v_inventory jsonb; v_sales jsonb; v_cash_register jsonb; v_reports jsonb;
begin
 if coalesce(auth.role(),'')<>'service_role' then
  raise exception 'Service role required';
 end if;
 if exists(select 1 from jsonb_each(coalesce(p_permissions,'{}'::jsonb)) e where e.key not in ('view','create','edit','delete','inventory','sales','purchases','expenses','supplier_payments','customer_payments','cash_register','reports')) then
  raise exception 'Invalid staff permission';
 end if;
 if jsonb_typeof(p_permissions->'reports') is not null and jsonb_typeof(p_permissions->'reports')<>'object' then raise exception 'Reports permissions must be an object'; end if;
 if exists(select 1 from jsonb_each(coalesce(p_permissions->'reports','{}'::jsonb)) e where e.key not in ('view','export') or jsonb_typeof(e.value)<>'boolean') then raise exception 'Invalid Reports permission'; end if;
 v_permissions:=coalesce(p_permissions,'{}'::jsonb);
 insert into public.branch_memberships(business_id,branch_id,user_id,role,permissions)
 values(p_business_id,p_branch_id,p_user_id,p_role,v_permissions)
 on conflict(branch_id,user_id) do update set permissions=excluded.permissions,role=excluded.role
 returning branch_id into v_membership_id;
 return jsonb_build_object('success',true,'permissions',v_permissions,'branch_id',v_membership_id);
end;
$function$;

revoke all on function public.issue_customer_store_credit(uuid,uuid,jsonb) from public,anon;
revoke all on function public.redeem_customer_store_credit(uuid,uuid,jsonb) from public,anon;
grant execute on function public.issue_customer_store_credit(uuid,uuid,jsonb) to authenticated,service_role;
grant execute on function public.redeem_customer_store_credit(uuid,uuid,jsonb) to authenticated,service_role;
revoke all on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb) to service_role;

alter table public.customers enable row level security;
alter table public.customer_store_credits enable row level security;
alter table public.customer_store_credit_transactions enable row level security;
grant select on public.customers,public.customer_store_credits,public.customer_store_credit_transactions to authenticated;
create policy customers_branch_select on public.customers
 for select to authenticated using (public.has_branch_access(business_id,branch_id,'view'));
create policy customer_store_credits_branch_select on public.customer_store_credits
 for select to authenticated using (public.has_branch_access(business_id,branch_id,'view'));
create policy customer_store_credit_transactions_branch_select on public.customer_store_credit_transactions
 for select to authenticated using (public.has_branch_access(business_id,branch_id,'view'));

