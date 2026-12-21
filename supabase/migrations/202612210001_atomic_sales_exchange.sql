-- Atomic cloud exchange: original invoice, returned stock, replacement stock,
-- customer credit and extra cash receipt are committed as one transaction.

create table if not exists public.sales_exchanges (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null,
  sale_id uuid not null,
  invoice_number text not null,
  customer_id uuid,
  customer_name text,
  return_value numeric(14,2) not null check(return_value>0),
  replacement_value numeric(14,2) not null check(replacement_value>0),
  payment_received numeric(14,2) not null default 0 check(payment_received>=0),
  payment_method text,
  customer_credit numeric(14,2) not null default 0 check(customer_credit>=0),
  old_due numeric(14,2) not null default 0 check(old_due>=0),
  new_due numeric(14,2) not null default 0 check(new_due>=0),
  reason text not null default 'Exchange',
  idempotency_key uuid not null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique(business_id,id),
  unique(business_id,idempotency_key),
  foreign key(branch_id,business_id) references public.branches(id,business_id),
  foreign key(business_id,sale_id) references public.sales(business_id,id) on delete restrict,
  foreign key(business_id,customer_id) references public.customers(business_id,id)
);

create table if not exists public.sales_exchange_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  exchange_id uuid not null,
  item_type text not null check(item_type in ('returned','replacement')),
  sale_item_id uuid,
  product_id uuid,
  product_name text not null,
  product_code text,
  quantity numeric(14,3) not null check(quantity>0),
  unit_price numeric(14,2) not null check(unit_price>=0),
  line_total numeric(14,2) not null check(line_total>=0),
  line_cost numeric(14,2) not null check(line_cost>=0),
  created_at timestamptz not null default now(),
  foreign key(business_id,exchange_id) references public.sales_exchanges(business_id,id) on delete cascade,
  foreign key(business_id,sale_item_id) references public.sale_items(business_id,id),
  foreign key(business_id,product_id) references public.products(business_id,id)
);

create index if not exists sales_exchanges_branch_date_idx
  on public.sales_exchanges(business_id,branch_id,created_at desc);
create index if not exists sales_exchange_items_exchange_idx
  on public.sales_exchange_items(business_id,exchange_id);

alter table public.sales_exchanges enable row level security;
alter table public.sales_exchange_items enable row level security;
revoke all on public.sales_exchanges,public.sales_exchange_items from anon,authenticated;
grant select on public.sales_exchanges,public.sales_exchange_items to authenticated;
drop policy if exists sales_exchanges_branch_select on public.sales_exchanges;
create policy sales_exchanges_branch_select on public.sales_exchanges
for select to authenticated using(public.has_branch_access(business_id,branch_id,'view'));
drop policy if exists sales_exchange_items_branch_select on public.sales_exchange_items;
create policy sales_exchange_items_branch_select on public.sales_exchange_items
for select to authenticated using(exists(
  select 1 from public.sales_exchanges e
  where e.business_id=sales_exchange_items.business_id
    and e.id=sales_exchange_items.exchange_id
    and public.has_branch_access(e.business_id,e.branch_id,'view')
));

alter table public.business_transaction_requests
  drop constraint if exists business_transaction_requests_operation_check;
alter table public.business_transaction_requests
  add constraint business_transaction_requests_operation_check
  check(operation=any(array['pos_sale','purchase','sales_return','sales_exchange']::text[]));

create or replace function public.commit_sales_exchange(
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
  v_user_id uuid:=auth.uid();
  v_branch_id uuid;
  v_sale_id uuid;
  v_sale public.sales%rowtype;
  v_customer_id uuid;
  v_exchange_id uuid;
  v_exchange_number text;
  v_item jsonb;
  v_sale_item public.sale_items%rowtype;
  v_product public.products%rowtype;
  v_qty numeric(14,3);
  v_amount numeric(14,2);
  v_cost numeric(14,2);
  v_return_value numeric(14,2):=0;
  v_return_cost numeric(14,2):=0;
  v_replacement_value numeric(14,2):=0;
  v_replacement_cost numeric(14,2):=0;
  v_payment numeric(14,2):=0;
  v_credit numeric(14,2):=0;
  v_new_total numeric(14,2);
  v_new_received numeric(14,2);
  v_new_due numeric(14,2);
  v_new_cost numeric(14,2);
  v_new_profit numeric(14,2);
  v_new_points integer;
  v_method text;
  v_credit_id uuid;
  v_existing jsonb;
  v_saved_payload jsonb;
  v_line_count integer:=0;
  v_credit_ref text;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null or coalesce(jsonb_typeof(p_payload),'')<>'object' then
    raise exception 'Invalid exchange request';
  end if;
  v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
  v_sale_id:=nullif(p_payload->>'sale_id','')::uuid;
  v_payment:=coalesce(nullif(p_payload->>'payment_received','')::numeric,0);
  v_method:=lower(pg_catalog.btrim(coalesce(p_payload->>'payment_method','cash')));
  if v_branch_id is null or v_sale_id is null or v_payment<0 or v_payment>999999999999
     or v_method not in ('cash','jazzcash','easypaisa','bank','card','other')
     or coalesce(jsonb_typeof(p_payload->'returned_items'),'')<>'array'
     or jsonb_array_length(p_payload->'returned_items')<1
     or jsonb_array_length(p_payload->'returned_items')>500
     or coalesce(jsonb_typeof(p_payload->'replacement_items'),'')<>'array'
     or jsonb_array_length(p_payload->'replacement_items')<1
     or jsonb_array_length(p_payload->'replacement_items')>500 then
    raise exception 'Branch, invoice, returned items and replacement items are required';
  end if;
  if not public.has_branch_access(p_business_id,v_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;

  insert into public.business_transaction_requests(business_id,operation,idempotency_key,request_payload,created_by)
  values(p_business_id,'sales_exchange',p_idempotency_key,p_payload,v_user_id)
  on conflict(business_id,operation,idempotency_key) do nothing;
  if not found then
    select r.result,r.request_payload into v_existing,v_saved_payload
    from public.business_transaction_requests r
    where r.business_id=p_business_id and r.operation='sales_exchange'
      and r.idempotency_key=p_idempotency_key for update;
    if v_saved_payload is distinct from p_payload then
      raise exception 'Idempotency key already used for a different exchange';
    end if;
    if v_existing is not null then return v_existing; end if;
    raise exception 'Matching exchange is still processing';
  end if;

  select s.* into v_sale from public.sales s
  where s.id=v_sale_id and s.business_id=p_business_id and s.branch_id=v_branch_id
  for update;
  if not found then raise exception 'Original invoice not found in selected branch'; end if;
  v_customer_id:=v_sale.customer_id;

  -- Lock and validate returned invoice lines before changing any inventory.
  for v_item in select value from jsonb_array_elements(p_payload->'returned_items')
  loop
    v_line_count:=v_line_count+1;
    if nullif(v_item->>'sale_item_id','') is null then raise exception 'Returned line identity is required'; end if;
    v_qty:=nullif(v_item->>'quantity','')::numeric;
    if v_qty is null or v_qty<=0 or v_qty>999999 then raise exception 'Invalid returned quantity'; end if;
    select si.* into v_sale_item from public.sale_items si
    where si.id=(v_item->>'sale_item_id')::uuid and si.business_id=p_business_id and si.sale_id=v_sale_id
    for update;
    if not found or v_qty>(v_sale_item.quantity-v_sale_item.returned_quantity) then
      raise exception 'Return quantity exceeds invoice line remaining quantity';
    end if;
    if v_sale_item.product_id is null then raise exception 'A returned invoice line has no stock product'; end if;
    select p.* into v_product from public.products p
    where p.id=v_sale_item.product_id and p.business_id=p_business_id and p.branch_id=v_branch_id
    for update;
    if not found then raise exception 'Returned product is not in selected branch'; end if;
    v_return_value:=v_return_value+round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_return_cost:=v_return_cost+round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
  end loop;
  if v_return_value<=0 then raise exception 'Returned value must be positive'; end if;

  -- Validate replacement product stock and price using database values, never browser prices.
  for v_item in select value from jsonb_array_elements(p_payload->'replacement_items')
  loop
    v_qty:=nullif(v_item->>'quantity','')::numeric;
    if nullif(v_item->>'product_id','') is null or v_qty is null or v_qty<=0 or v_qty>999999 then
      raise exception 'Invalid replacement product or quantity';
    end if;
    select p.* into v_product from public.products p
    where p.id=(v_item->>'product_id')::uuid and p.business_id=p_business_id
      and p.branch_id=v_branch_id and p.is_active=true
    for update;
    if not found then raise exception 'Replacement product not found in selected branch'; end if;
    if v_product.quantity<v_qty then raise exception 'Insufficient replacement stock for %',v_product.name; end if;
    v_replacement_value:=v_replacement_value+round(v_product.sale_price*v_qty,2);
    v_replacement_cost:=v_replacement_cost+round(v_product.purchase_price*v_qty,2);
  end loop;
  v_return_value:=round(v_return_value,2);
  v_return_cost:=round(v_return_cost,2);
  v_replacement_value:=round(v_replacement_value,2);
  v_replacement_cost:=round(v_replacement_cost,2);
  if v_replacement_value<=0 then raise exception 'Replacement value must be positive'; end if;
  if v_payment>greatest(v_replacement_value-v_return_value,0) then
    raise exception 'Payment exceeds exchange amount due';
  end if;
  v_credit:=greatest(round(v_return_value-v_sale.remaining-v_replacement_value,2),0);
  if v_credit>0 and v_customer_id is null then
    raise exception 'Walk-in invoice cannot receive customer store credit; attach a customer first';
  end if;

  v_new_total:=greatest(round(v_sale.total-v_return_value+v_replacement_value,2),0);
  v_new_received:=greatest(round(v_sale.received+v_payment-v_credit,2),0);
  v_new_due:=greatest(round(v_new_total-v_new_received,2),0);
  v_new_cost:=greatest(round(v_sale.cost-v_return_cost+v_replacement_cost,2),0);
  v_new_profit:=round(v_new_total-v_new_cost,2);
  v_new_points:=case when v_customer_id is null then 0 else floor(v_new_total/100)::integer end;

  v_exchange_number:='EXC-'||upper(substr(replace(p_idempotency_key::text,'-',''),1,12));
  insert into public.sales_exchanges(
    business_id,branch_id,sale_id,invoice_number,customer_id,customer_name,
    return_value,replacement_value,payment_received,payment_method,customer_credit,
    old_due,new_due,reason,idempotency_key,created_by
  ) values(
    p_business_id,v_branch_id,v_sale_id,v_sale.invoice_number,v_customer_id,v_sale.customer_name,
    v_return_value,v_replacement_value,v_payment,case when v_payment>0 then v_method else null end,
    v_credit,v_sale.remaining,v_new_due,coalesce(nullif(p_payload->>'reason',''),'Exchange'),
    p_idempotency_key,v_user_id
  ) returning id into v_exchange_id;

  for v_item in select value from jsonb_array_elements(p_payload->'returned_items')
  loop
    v_qty:=(v_item->>'quantity')::numeric;
    select si.* into v_sale_item from public.sale_items si
    where si.id=(v_item->>'sale_item_id')::uuid and si.business_id=p_business_id and si.sale_id=v_sale_id for update;
    v_amount:=round((v_sale_item.line_total/v_sale_item.quantity)*v_qty,2);
    v_cost:=round((v_sale_item.line_cost/v_sale_item.quantity)*v_qty,2);
    update public.sale_items set returned_quantity=returned_quantity+v_qty
    where id=v_sale_item.id and business_id=p_business_id;
    update public.products set quantity=quantity+v_qty,updated_at=now()
    where id=v_sale_item.product_id and business_id=p_business_id and branch_id=v_branch_id;
    insert into public.sales_exchange_items(business_id,exchange_id,item_type,sale_item_id,product_id,product_name,product_code,quantity,unit_price,line_total,line_cost)
    values(p_business_id,v_exchange_id,'returned',v_sale_item.id,v_sale_item.product_id,v_sale_item.product_name,v_sale_item.product_code,
      v_qty,v_sale_item.unit_price,v_amount,v_cost);
  end loop;

  for v_item in select value from jsonb_array_elements(p_payload->'replacement_items')
  loop
    v_qty:=(v_item->>'quantity')::numeric;
    select p.* into v_product from public.products p
    where p.id=(v_item->>'product_id')::uuid and p.business_id=p_business_id and p.branch_id=v_branch_id for update;
    v_amount:=round(v_product.sale_price*v_qty,2);
    v_cost:=round(v_product.purchase_price*v_qty,2);
    update public.products set quantity=quantity-v_qty,updated_at=now()
    where id=v_product.id and business_id=p_business_id and branch_id=v_branch_id;
    insert into public.sale_items(
      business_id,sale_id,product_id,product_name,product_code,quantity,unit_price,purchase_price,discount,line_total,line_cost,line_profit
    ) values(
      p_business_id,v_sale_id,v_product.id,v_product.name,v_product.code,v_qty,v_product.sale_price,v_product.purchase_price,
      0,v_amount,v_cost,round(v_amount-v_cost,2)
    );
    insert into public.sales_exchange_items(business_id,exchange_id,item_type,product_id,product_name,product_code,quantity,unit_price,line_total,line_cost)
    values(p_business_id,v_exchange_id,'replacement',v_product.id,v_product.name,v_product.code,v_qty,v_product.sale_price,v_amount,v_cost);
  end loop;

  update public.sales set total=v_new_total,received=v_new_received,remaining=v_new_due,
    cost=v_new_cost,profit=v_new_profit,loyalty_points_earned=v_new_points
  where id=v_sale_id and business_id=p_business_id;
  if v_customer_id is not null then
    update public.customers set loyalty_points=greatest(0,coalesce(loyalty_points,0)-(v_sale.loyalty_points_earned-v_new_points))
    where id=v_customer_id and business_id=p_business_id;
  end if;

  if v_payment>0 then
    insert into public.sale_payments(business_id,sale_id,entry_type,amount,payment_method,reference,note,idempotency_key,received_by)
    values(p_business_id,v_sale_id,'receipt',v_payment,v_method,v_exchange_number,'Exchange additional payment',p_idempotency_key,v_user_id);
    insert into public.cash_ledger_entries(
      business_id,branch_id,entry_type,direction,amount,payment_method,source_table,source_id,source_event_id,idempotency_key,created_by,reference,party_label,metadata
    ) values(
      p_business_id,v_branch_id,'sale_receipt','in',v_payment,v_method,'sales_exchanges',v_exchange_id,v_exchange_id,
      p_idempotency_key,v_user_id,v_sale.invoice_number,v_sale.customer_name,
      jsonb_build_object('exchange_id',v_exchange_id,'sale_id',v_sale_id)
    );
  end if;

  if v_credit>0 then
    v_credit_ref:=v_exchange_number;
    insert into public.customer_store_credits(
      business_id,branch_id,customer_id,source_sale_id,reference,original_amount,remaining,status,note,idempotency_key,created_by
    ) values(
      p_business_id,v_branch_id,v_customer_id,v_sale_id,v_credit_ref,v_credit,v_credit,'open',
      'Exchange excess value for invoice '||v_sale.invoice_number,p_idempotency_key,v_user_id
    ) returning id into v_credit_id;
    insert into public.customer_store_credit_transactions(
      business_id,credit_id,branch_id,customer_id,sale_id,transaction_type,amount,balance_after,note,idempotency_key,created_by
    ) values(
      p_business_id,v_credit_id,v_branch_id,v_customer_id,v_sale_id,'issue',v_credit,v_credit,
      'Exchange excess value',p_idempotency_key,v_user_id
    );
  end if;

  v_existing:=jsonb_build_object(
    'success',true,'operation','sales_exchange','exchange_id',v_exchange_id,
    'exchange_number',v_exchange_number,'sale_id',v_sale_id,'invoice_number',v_sale.invoice_number,
    'return_value',v_return_value,'replacement_value',v_replacement_value,
    'payment_received',v_payment,'customer_credit',v_credit,'credit_id',v_credit_id,
    'remaining',v_new_due,'cost',v_new_cost,'profit',v_new_profit
  );
  update public.business_transaction_requests set result=v_existing,completed_at=now()
  where business_id=p_business_id and operation='sales_exchange' and idempotency_key=p_idempotency_key;
  return v_existing;
end;
$function$;

revoke all on function public.commit_sales_exchange(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_sales_exchange(uuid,uuid,jsonb) to authenticated;

comment on table public.sales_exchanges is
  'Atomic invoice exchange header; returned and replacement inventory, invoice balance, optional cash receipt and store credit are posted together.';
