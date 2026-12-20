create table if not exists public.customer_store_credits (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null,
  customer_id uuid not null,
  source_sale_id uuid,
  reference text not null,
  original_amount numeric(14,2) not null check (original_amount > 0),
  remaining numeric(14,2) not null check (remaining >= 0 and remaining <= original_amount),
  status text not null default 'open' check (status in ('open','partially_used','closed','void')),
  note text,
  idempotency_key uuid not null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (business_id,id),
  unique (business_id,idempotency_key),
  foreign key (branch_id,business_id) references public.branches(id,business_id),
  foreign key (business_id,customer_id) references public.customers(business_id,id),
  foreign key (business_id,source_sale_id) references public.sales(business_id,id)
);

create table if not exists public.customer_store_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  credit_id uuid not null,
  branch_id uuid not null,
  customer_id uuid not null,
  sale_id uuid,
  transaction_type text not null check (transaction_type in ('issue','redeem','void')),
  amount numeric(14,2) not null check (amount > 0),
  balance_after numeric(14,2) not null check (balance_after >= 0),
  note text,
  idempotency_key uuid not null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (business_id,idempotency_key),
  foreign key (business_id,credit_id) references public.customer_store_credits(business_id,id) on delete restrict,
  foreign key (branch_id,business_id) references public.branches(id,business_id),
  foreign key (business_id,customer_id) references public.customers(business_id,id),
  foreign key (business_id,sale_id) references public.sales(business_id,id)
);

create index if not exists customer_store_credits_customer_idx
  on public.customer_store_credits(business_id,customer_id,status);
create index if not exists customer_store_credit_transactions_credit_idx
  on public.customer_store_credit_transactions(business_id,credit_id,created_at);

alter table public.customer_store_credits enable row level security;
alter table public.customer_store_credit_transactions enable row level security;
revoke all on public.customer_store_credits, public.customer_store_credit_transactions from anon,authenticated;
grant select on public.customer_store_credits, public.customer_store_credit_transactions to authenticated;

drop policy if exists customer_store_credits_branch_select on public.customer_store_credits;
create policy customer_store_credits_branch_select on public.customer_store_credits
for select to authenticated
using (public.has_branch_access(business_id,branch_id,'view'));

drop policy if exists customer_store_credit_transactions_branch_select on public.customer_store_credit_transactions;
create policy customer_store_credit_transactions_branch_select on public.customer_store_credit_transactions
for select to authenticated
using (public.has_branch_access(business_id,branch_id,'view'));

create or replace function public.issue_customer_store_credit(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_branch_id uuid;
  v_customer_id uuid;
  v_source_sale_id uuid;
  v_amount numeric(14,2);
  v_reference text;
  v_note text;
  v_credit_id uuid;
  v_transaction_id uuid;
  v_existing public.customer_store_credits%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null or coalesce(jsonb_typeof(p_payload),'') <> 'object' then
    raise exception 'Invalid store credit issue request';
  end if;
  v_branch_id := nullif(p_payload->>'branch_id','')::uuid;
  v_customer_id := nullif(p_payload->>'customer_id','')::uuid;
  v_source_sale_id := nullif(p_payload->>'source_sale_id','')::uuid;
  v_amount := nullif(p_payload->>'amount','')::numeric;
  v_reference := nullif(pg_catalog.btrim(coalesce(p_payload->>'reference','')),'');
  v_note := nullif(pg_catalog.btrim(coalesce(p_payload->>'note','')),'');
  if v_branch_id is null or v_customer_id is null or v_amount is null or v_amount <= 0 or v_amount > 999999999999
     or pg_catalog.length(coalesce(v_reference,''))>100 or pg_catalog.length(coalesce(v_note,''))>1000 then
    raise exception 'Branch, customer and positive credit amount are required';
  end if;
  if not public.has_branch_access(p_business_id,v_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;
  if not exists(select 1 from public.customers c where c.id=v_customer_id and c.business_id=p_business_id and c.branch_id=v_branch_id) then
    raise exception 'Customer not found in selected branch';
  end if;
  if v_source_sale_id is not null and not exists(
    select 1 from public.sales s where s.id=v_source_sale_id and s.business_id=p_business_id
      and s.branch_id=v_branch_id and s.customer_id=v_customer_id
  ) then raise exception 'Source invoice does not belong to this customer and branch'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text||':'||p_idempotency_key::text,0));
  select c.* into v_existing from public.customer_store_credits c
    where c.business_id=p_business_id and c.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.customer_id<>v_customer_id or v_existing.branch_id<>v_branch_id
      or v_existing.original_amount<>v_amount or v_existing.source_sale_id is distinct from v_source_sale_id
      or v_existing.reference is distinct from v_reference or v_existing.note is distinct from v_note then
      raise exception 'Idempotency key already used for a different credit issue';
    end if;
    select t.id into v_transaction_id from public.customer_store_credit_transactions t
      where t.business_id=p_business_id and t.idempotency_key=p_idempotency_key;
    return jsonb_build_object('success',true,'credit_id',v_existing.id,'transaction_id',v_transaction_id,'remaining',v_existing.remaining,'replayed',true);
  end if;

  insert into public.customer_store_credits(
    business_id,branch_id,customer_id,source_sale_id,reference,original_amount,remaining,status,note,idempotency_key,created_by
  ) values (
    p_business_id,v_branch_id,v_customer_id,v_source_sale_id,
    coalesce(v_reference,'SC-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
    v_amount,v_amount,'open',v_note,p_idempotency_key,v_user_id
  ) returning id into v_credit_id;

  insert into public.customer_store_credit_transactions(
    business_id,credit_id,branch_id,customer_id,sale_id,transaction_type,amount,balance_after,note,idempotency_key,created_by
  ) values (
    p_business_id,v_credit_id,v_branch_id,v_customer_id,v_source_sale_id,'issue',v_amount,v_amount,v_note,p_idempotency_key,v_user_id
  ) returning id into v_transaction_id;

  return jsonb_build_object('success',true,'credit_id',v_credit_id,'transaction_id',v_transaction_id,'remaining',v_amount,'replayed',false);
end;
$function$;

create or replace function public.redeem_customer_store_credit(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_branch_id uuid;
  v_customer_id uuid;
  v_credit_id uuid;
  v_sale_id uuid;
  v_amount numeric(14,2);
  v_note text;
  v_credit public.customer_store_credits%rowtype;
  v_sale public.sales%rowtype;
  v_existing public.customer_store_credit_transactions%rowtype;
  v_transaction_id uuid;
  v_new_credit_balance numeric(14,2);
  v_new_received numeric(14,2);
  v_new_due numeric(14,2);
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null or coalesce(jsonb_typeof(p_payload),'') <> 'object' then
    raise exception 'Invalid store credit redemption request';
  end if;
  v_branch_id := nullif(p_payload->>'branch_id','')::uuid;
  v_customer_id := nullif(p_payload->>'customer_id','')::uuid;
  v_credit_id := nullif(p_payload->>'credit_id','')::uuid;
  v_sale_id := nullif(p_payload->>'sale_id','')::uuid;
  v_amount := nullif(p_payload->>'amount','')::numeric;
  v_note := nullif(pg_catalog.btrim(coalesce(p_payload->>'note','')),'');
  if v_branch_id is null or v_customer_id is null or v_credit_id is null or v_sale_id is null
     or v_amount is null or v_amount<=0 or v_amount>999999999999
     or pg_catalog.length(coalesce(v_note,''))>1000 then
    raise exception 'Branch, customer, credit, invoice and positive amount are required';
  end if;
  if not public.has_branch_access(p_business_id,v_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text||':'||p_idempotency_key::text,0));
  select t.* into v_existing from public.customer_store_credit_transactions t
    where t.business_id=p_business_id and t.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.credit_id<>v_credit_id or v_existing.sale_id is distinct from v_sale_id
      or v_existing.customer_id<>v_customer_id or v_existing.transaction_type<>'redeem'
      or v_existing.amount<>v_amount then
      raise exception 'Idempotency key already used for a different credit redemption';
    end if;
    select c.remaining into v_new_credit_balance from public.customer_store_credits c
      where c.id=v_credit_id and c.business_id=p_business_id;
    select s.received,s.remaining into v_new_received,v_new_due from public.sales s
      where s.id=v_sale_id and s.business_id=p_business_id;
    return jsonb_build_object('success',true,'transaction_id',v_existing.id,'credit_id',v_credit_id,'sale_id',v_sale_id,'remaining_credit',v_new_credit_balance,'received',v_new_received,'remaining_due',v_new_due,'replayed',true);
  end if;

  select c.* into v_credit from public.customer_store_credits c
    where c.id=v_credit_id and c.business_id=p_business_id for update;
  if not found or v_credit.branch_id<>v_branch_id or v_credit.customer_id<>v_customer_id then
    raise exception 'Store credit not found for selected customer and branch';
  end if;
  if v_credit.status in ('closed','void') or v_credit.remaining<=0 then raise exception 'Store credit is closed or exhausted'; end if;

  select s.* into v_sale from public.sales s
    where s.id=v_sale_id and s.business_id=p_business_id and s.branch_id=v_branch_id for update;
  if not found or v_sale.customer_id is distinct from v_customer_id then
    raise exception 'Invoice does not belong to selected customer and branch';
  end if;
  if v_amount>v_credit.remaining or v_amount>v_sale.remaining then
    raise exception 'Redemption exceeds available credit or invoice outstanding';
  end if;

  v_new_credit_balance := round(v_credit.remaining-v_amount,2);
  v_new_received := round(v_sale.received+v_amount,2);
  v_new_due := greatest(round(v_sale.total-v_new_received,2),0);

  update public.customer_store_credits
    set remaining=v_new_credit_balance,
        status=case when v_new_credit_balance<=0 then 'closed' else 'partially_used' end
    where id=v_credit_id and business_id=p_business_id;

  update public.sales set received=v_new_received,remaining=v_new_due
    where id=v_sale_id and business_id=p_business_id;

  insert into public.customer_store_credit_transactions(
    business_id,credit_id,branch_id,customer_id,sale_id,transaction_type,amount,balance_after,note,idempotency_key,created_by
  ) values (
    p_business_id,v_credit_id,v_branch_id,v_customer_id,v_sale_id,'redeem',v_amount,v_new_credit_balance,v_note,p_idempotency_key,v_user_id
  ) returning id into v_transaction_id;

  return jsonb_build_object('success',true,'transaction_id',v_transaction_id,'credit_id',v_credit_id,'sale_id',v_sale_id,'remaining_credit',v_new_credit_balance,'received',v_new_received,'remaining_due',v_new_due,'replayed',false);
end;
$function$;

revoke all on function public.issue_customer_store_credit(uuid,uuid,jsonb) from public,anon;
revoke all on function public.redeem_customer_store_credit(uuid,uuid,jsonb) from public,anon;
grant execute on function public.issue_customer_store_credit(uuid,uuid,jsonb) to authenticated;
grant execute on function public.redeem_customer_store_credit(uuid,uuid,jsonb) to authenticated;

comment on table public.customer_store_credits is
  'Branch-scoped customer store credit balances; mutations only through atomic RPCs.';
comment on table public.customer_store_credit_transactions is
  'Append-only audit trail for store credit issue and redemption.';
