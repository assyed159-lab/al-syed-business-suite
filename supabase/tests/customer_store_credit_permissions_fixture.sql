-- Disposable PostgreSQL fixture for Customer Store Credit permission migration.
\ir inventory_permissions_postgres_fixture.sql


-- Minimal customer table for direct column-privilege regression coverage.
create table public.customers (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 name text not null,
 phone text,
 address text,
 membership text default 'Basic',
 notes text,
 created_at timestamptz not null default now(),
 loyalty_points integer not null default 0,
 idempotency_key uuid
);
alter table public.customers enable row level security;
grant select on public.customers to authenticated;
create policy customers_branch_select on public.customers
 for select to authenticated using (public.has_branch_access(business_id,branch_id,'view'));

-- Minimal read-side financial tables for branch-scoped visibility tests.
create table public.customer_store_credits (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 customer_id uuid not null,
 remaining numeric(14,2) not null default 0
);
create table public.customer_store_credit_transactions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 credit_id uuid not null,
 amount numeric(14,2) not null default 0
);
alter table public.customer_store_credits enable row level security;
alter table public.customer_store_credit_transactions enable row level security;
grant select on public.customer_store_credits, public.customer_store_credit_transactions to authenticated;
create policy customer_store_credits_branch_select on public.customer_store_credits
 for select to authenticated using (public.has_branch_access(business_id,branch_id,'view'));
create policy customer_store_credit_transactions_branch_select on public.customer_store_credit_transactions
 for select to authenticated using (public.has_branch_access(business_id,branch_id,'view'));

-- Minimal transaction RPCs preserve the authorization anchors from production.
create function public.issue_customer_store_credit(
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

create function public.redeem_customer_store_credit(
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

revoke all on function public.issue_customer_store_credit(uuid,uuid,jsonb) from public,anon;
revoke all on function public.redeem_customer_store_credit(uuid,uuid,jsonb) from public,anon;
grant execute on function public.issue_customer_store_credit(uuid,uuid,jsonb) to authenticated,service_role;
grant execute on function public.redeem_customer_store_credit(uuid,uuid,jsonb) to authenticated,service_role;
