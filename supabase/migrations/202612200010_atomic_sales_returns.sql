alter table public.sale_items
  add column if not exists returned_quantity numeric(14,3) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.sale_items'::regclass
      and conname='sale_items_returned_quantity_check'
  ) then
    alter table public.sale_items
      add constraint sale_items_returned_quantity_check
      check (returned_quantity >= 0 and returned_quantity <= quantity);
  end if;
end $$;

create unique index if not exists sale_items_business_id_id_unique
  on public.sale_items(business_id,id);

create table if not exists public.sales_returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null,
  sale_id uuid not null,
  invoice_number text not null,
  customer_id uuid,
  customer_name text,
  amount numeric(14,2) not null check (amount > 0),
  applied_to_due numeric(14,2) not null default 0 check (applied_to_due >= 0),
  refund_amount numeric(14,2) not null default 0 check (refund_amount >= 0),
  refund_method text,
  refund_status text not null default 'not_required'
    check (refund_status in ('not_required','pending_manual_refund','paid')),
  reason text not null default 'Customer return',
  restocked boolean not null default true,
  idempotency_key uuid not null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  refunded_at timestamptz,
  unique (business_id,id),
  unique (business_id,idempotency_key),
  foreign key (branch_id,business_id) references public.branches(id,business_id),
  foreign key (business_id,sale_id) references public.sales(business_id,id) on delete restrict,
  foreign key (business_id,customer_id) references public.customers(business_id,id)
);

create table if not exists public.sales_return_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  return_id uuid not null,
  sale_item_id uuid not null,
  product_id uuid,
  product_name text not null,
  product_code text,
  quantity numeric(14,3) not null check (quantity > 0),
  amount numeric(14,2) not null check (amount >= 0),
  cost numeric(14,2) not null check (cost >= 0),
  restocked boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (business_id,return_id) references public.sales_returns(business_id,id) on delete cascade,
  foreign key (business_id,sale_item_id) references public.sale_items(business_id,id) on delete restrict,
  foreign key (business_id,product_id) references public.products(business_id,id)
);

create index if not exists sales_returns_branch_date_idx
  on public.sales_returns(business_id,branch_id,created_at desc);
create index if not exists sales_returns_sale_idx
  on public.sales_returns(business_id,sale_id,created_at desc);
create index if not exists sales_return_items_return_idx
  on public.sales_return_items(business_id,return_id);

alter table public.sales_returns enable row level security;
alter table public.sales_return_items enable row level security;
revoke all on public.sales_returns, public.sales_return_items from anon,authenticated;
grant select on public.sales_returns, public.sales_return_items to authenticated;

drop policy if exists sales_returns_branch_select on public.sales_returns;
create policy sales_returns_branch_select on public.sales_returns
for select to authenticated
using (public.has_branch_access(business_id,branch_id,'view'));

drop policy if exists sales_return_items_branch_select on public.sales_return_items;
create policy sales_return_items_branch_select on public.sales_return_items
for select to authenticated
using (
  exists (
    select 1 from public.sales_returns r
    where r.business_id=sales_return_items.business_id
      and r.id=sales_return_items.return_id
      and public.has_branch_access(r.business_id,r.branch_id,'view')
  )
);

create or replace function public.commit_sales_return(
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
  v_sale_id uuid;
  v_sale public.sales%rowtype;
  v_return_id uuid;
  v_return_number text;
  v_reason text;
  v_restock boolean;
  v_refund_method text;
  v_item jsonb;
  v_sale_item public.sale_items%rowtype;
  v_product public.products%rowtype;
  v_qty numeric(14,3);
  v_item_amount numeric(14,2);
  v_item_cost numeric(14,2);
  v_total_amount numeric(14,2) := 0;
  v_total_cost numeric(14,2) := 0;
  v_applied_to_due numeric(14,2);
  v_refund_amount numeric(14,2);
  v_new_total numeric(14,2);
  v_new_received numeric(14,2);
  v_new_remaining numeric(14,2);
  v_new_cost numeric(14,2);
  v_new_profit numeric(14,2);
  v_new_points integer;
  v_existing jsonb;
  v_saved_payload jsonb;
  v_item_count integer := 0;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null
     or coalesce(jsonb_typeof(p_payload),'') <> 'object' then
    raise exception 'Invalid sales return request';
  end if;

  v_branch_id := nullif(p_payload->>'branch_id','')::uuid;
  v_sale_id := nullif(p_payload->>'sale_id','')::uuid;
  v_reason := coalesce(nullif(pg_catalog.btrim(coalesce(p_payload->>'reason','')),''),'Customer return');
  v_restock := coalesce((p_payload->>'restock')::boolean,true);
  v_refund_method := lower(pg_catalog.btrim(coalesce(p_payload->>'refund_method','cash')));

  if v_branch_id is null or v_sale_id is null
     or coalesce(jsonb_typeof(p_payload->'items'),'') <> 'array'
     or jsonb_array_length(p_payload->'items') < 1
     or jsonb_array_length(p_payload->'items') > 500
     or pg_catalog.length(v_reason)>500 then
    raise exception 'Branch, invoice, reason and return items are required';
  end if;
  if v_refund_method not in ('cash','jazzcash','easypaisa','bank','card','other') then
    raise exception 'Unsupported refund method';
  end if;
  if not public.has_branch_access(p_business_id,v_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;

  insert into public.business_transaction_requests
    (business_id,operation,idempotency_key,request_payload,created_by)
  values
    (p_business_id,'sales_return',p_idempotency_key,p_payload,v_user_id)
  on conflict (business_id,operation,idempotency_key) do nothing;

  if not found then
    select r.result,r.request_payload into v_existing,v_saved_payload
    from public.business_transaction_requests r
    where r.business_id=p_business_id and r.operation='sales_return'
      and r.idempotency_key=p_idempotency_key
    for update;
    if v_saved_payload is distinct from p_payload then
      raise exception 'Idempotency key was already used for a different return';
    end if;
    if v_existing is not null then return v_existing; end if;
    raise exception 'Matching return is still being processed';
  end if;

  select s.* into v_sale
  from public.sales s
  where s.id=v_sale_id and s.business_id=p_business_id and s.branch_id=v_branch_id
  for update;
  if not found then raise exception 'Original invoice not found in selected branch'; end if;

  for v_item in select value from jsonb_array_elements(p_payload->'items')
  loop
    v_item_count := v_item_count + 1;
    if nullif(v_item->>'sale_item_id','') is null then
      raise exception 'Each return item must identify its original invoice line';
    end if;
    v_qty := nullif(v_item->>'quantity','')::numeric;
    if v_qty is null or v_qty<=0 or v_qty>999999 then
      raise exception 'Invalid return quantity';
    end if;
    select si.* into v_sale_item
    from public.sale_items si
    where si.id=(v_item->>'sale_item_id')::uuid
      and si.business_id=p_business_id and si.sale_id=v_sale_id
    for update;
    if not found or v_qty > (v_sale_item.quantity-v_sale_item.returned_quantity) then
      raise exception 'Return quantity exceeds invoice line remaining quantity';
    end if;
    if v_restock and v_sale_item.product_id is not null then
      select p.* into v_product
      from public.products p
      where p.id=v_sale_item.product_id and p.business_id=p_business_id
        and p.branch_id=v_branch_id
      for update;
      if not found then raise exception 'Returned product is not in selected branch inventory'; end if;
    end if;
    v_item_amount := round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_item_cost := round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    v_total_amount := v_total_amount+v_item_amount;
    v_total_cost := v_total_cost+v_item_cost;
  end loop;

  v_total_amount := round(v_total_amount,2);
  v_total_cost := round(v_total_cost,2);
  if v_total_amount<=0 or v_total_amount>v_sale.total then
    raise exception 'Return value is invalid or exceeds invoice balance';
  end if;

  v_applied_to_due := least(v_sale.remaining,v_total_amount);
  v_refund_amount := greatest(round(v_total_amount-v_applied_to_due,2),0);
  v_new_total := greatest(round(v_sale.total-v_total_amount,2),0);
  v_new_received := greatest(round(v_sale.received-v_refund_amount,2),0);
  v_new_remaining := greatest(round(v_new_total-v_new_received,2),0);
  v_new_cost := greatest(round(v_sale.cost-v_total_cost,2),0);
  v_new_profit := round(v_new_total-v_new_cost,2);
  v_new_points := case when v_sale.customer_id is null then 0 else floor(v_new_total/100)::integer end;

  v_return_number := 'RET-'||upper(substr(replace(p_idempotency_key::text,'-',''),1,12));
  insert into public.sales_returns(
    business_id,branch_id,sale_id,invoice_number,customer_id,customer_name,
    amount,applied_to_due,refund_amount,refund_method,refund_status,
    reason,restocked,idempotency_key,created_by
  ) values (
    p_business_id,v_branch_id,v_sale_id,v_sale.invoice_number,v_sale.customer_id,
    v_sale.customer_name,v_total_amount,v_applied_to_due,v_refund_amount,
    case when v_refund_amount>0 then v_refund_method else null end,
    case when v_refund_amount>0 then 'pending_manual_refund' else 'not_required' end,
    v_reason,v_restock,p_idempotency_key,v_user_id
  ) returning id into v_return_id;

  for v_item in select value from jsonb_array_elements(p_payload->'items')
  loop
    v_qty := (v_item->>'quantity')::numeric;
    select si.* into v_sale_item
    from public.sale_items si
    where si.id=(v_item->>'sale_item_id')::uuid
      and si.business_id=p_business_id and si.sale_id=v_sale_id
    for update;
    v_item_amount := round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_item_cost := round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    update public.sale_items
      set returned_quantity=returned_quantity+v_qty
    where id=v_sale_item.id and business_id=p_business_id;

    if v_restock and v_sale_item.product_id is not null then
      update public.products
        set quantity=quantity+v_qty,updated_at=now()
      where id=v_sale_item.product_id and business_id=p_business_id
        and branch_id=v_branch_id;
    end if;

    insert into public.sales_return_items(
      business_id,return_id,sale_item_id,product_id,product_name,product_code,
      quantity,amount,cost,restocked
    ) values (
      p_business_id,v_return_id,v_sale_item.id,v_sale_item.product_id,
      v_sale_item.product_name,v_sale_item.product_code,v_qty,
      v_item_amount,v_item_cost,v_restock
    );
  end loop;

  update public.sales
    set total=v_new_total,
        received=v_new_received,
        remaining=v_new_remaining,
        cost=v_new_cost,
        profit=v_new_profit,
        loyalty_points_earned=v_new_points
  where id=v_sale_id and business_id=p_business_id;

  if v_sale.customer_id is not null then
    update public.customers
      set loyalty_points=greatest(0,coalesce(loyalty_points,0)-(v_sale.loyalty_points_earned-v_new_points))
    where id=v_sale.customer_id and business_id=p_business_id;
  end if;

  v_existing := jsonb_build_object(
    'success',true,'operation','sales_return','return_id',v_return_id,
    'return_number',v_return_number,'sale_id',v_sale_id,
    'invoice_number',v_sale.invoice_number,'amount',v_total_amount,
    'applied_to_due',v_applied_to_due,'refund_amount',v_refund_amount,
    'refund_status',case when v_refund_amount>0 then 'pending_manual_refund' else 'not_required' end,
    'remaining',v_new_remaining,'restocked',v_restock
  );

  update public.business_transaction_requests
    set result=v_existing,completed_at=now()
  where business_id=p_business_id and operation='sales_return'
    and idempotency_key=p_idempotency_key;
  return v_existing;
end;
$function$;

create or replace function public.confirm_sales_return_refund(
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
  v_return_id uuid;
  v_return public.sales_returns%rowtype;
  v_existing public.cash_ledger_entries%rowtype;
  v_payment_method text;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null
     or coalesce(jsonb_typeof(p_payload),'')<>'object' then
    raise exception 'Invalid refund confirmation request';
  end if;
  v_branch_id := nullif(p_payload->>'branch_id','')::uuid;
  v_return_id := nullif(p_payload->>'return_id','')::uuid;
  if v_branch_id is null or v_return_id is null
     or not public.has_branch_access(p_business_id,v_branch_id,'create') then
    raise exception 'Branch permission required';
  end if;

  select r.* into v_return
  from public.sales_returns r
  where r.id=v_return_id and r.business_id=p_business_id and r.branch_id=v_branch_id
  for update;
  if not found then raise exception 'Return record not found'; end if;

  select e.* into v_existing
  from public.cash_ledger_entries e
  where e.business_id=p_business_id and e.idempotency_key=p_idempotency_key
  for update;
  if found then
    if v_existing.source_table<>'sales_returns' or v_existing.source_id<>v_return_id
      or v_existing.entry_type<>'customer_refund' then
      raise exception 'Idempotency key was already used for another cash event';
    end if;
    return jsonb_build_object('success',true,'return_id',v_return_id,
      'ledger_entry_id',v_existing.id,'refund_amount',v_return.refund_amount,'replayed',true);
  end if;

  if v_return.refund_status<>'pending_manual_refund' or v_return.refund_amount<=0 then
    raise exception 'Refund is not pending or has already been confirmed';
  end if;

  v_payment_method := lower(pg_catalog.btrim(coalesce(v_return.refund_method,'cash')));
  insert into public.cash_ledger_entries(
    business_id,branch_id,entry_type,direction,amount,payment_method,
    source_table,source_id,source_event_id,idempotency_key,created_by,
    reference,party_label,metadata
  ) values (
    p_business_id,v_branch_id,'customer_refund','out',v_return.refund_amount,
    v_payment_method,'sales_returns',v_return.id,v_return.id,p_idempotency_key,
    v_user_id,v_return.invoice_number,v_return.customer_name,
    jsonb_build_object('return_id',v_return.id,'sale_id',v_return.sale_id,'reason',v_return.reason)
  ) returning * into v_existing;

  update public.sales_returns
    set refund_status='paid',refunded_at=now()
  where id=v_return_id and business_id=p_business_id;

  return jsonb_build_object('success',true,'return_id',v_return_id,
    'ledger_entry_id',v_existing.id,'refund_amount',v_return.refund_amount,'replayed',false);
end;
$function$;

revoke all on function public.commit_sales_return(uuid,uuid,jsonb) from public,anon;
revoke all on function public.confirm_sales_return_refund(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_sales_return(uuid,uuid,jsonb) to authenticated;
grant execute on function public.confirm_sales_return_refund(uuid,uuid,jsonb) to authenticated;

comment on table public.sales_returns is
  'Branch-scoped atomic return headers; refund payouts are separately confirmed to the cash ledger.';
comment on table public.sales_return_items is
  'Immutable returned item quantities and value snapshots for sales return audit history.';
