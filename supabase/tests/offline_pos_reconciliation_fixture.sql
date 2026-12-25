-- Minimal disposable fixture for the offline POS replay guard.
create role anon nologin;
create role authenticated nologin;

create schema auth;
create function auth.uid()
returns uuid
language sql
stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;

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
create table public.products (
  id uuid primary key,
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null references public.branches(id),
  name text not null,
  sale_price numeric(14,2) not null,
  quantity numeric(14,3) not null check (quantity >= 0),
  is_active boolean not null default true
);
create table public.business_transaction_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  operation text not null check (operation in ('pos_sale')),
  idempotency_key uuid not null,
  request_payload jsonb not null,
  result jsonb,
  created_by uuid not null,
  unique (business_id, operation, idempotency_key)
);

create function public.has_branch_module_access(
  p_business_id uuid, p_branch_id uuid, p_module text, p_permission text, p_action text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
    and p_module = 'sales'
    and p_permission = 'create'
    and p_action = 'create'
    and exists (
      select 1 from public.business_admins a
      join public.branches b on b.business_id = a.business_id
      where a.business_id = p_business_id
        and a.user_id = auth.uid()
        and b.id = p_branch_id
        and b.is_active
    );
$function$;

-- Test double for the deployed atomic POS RPC. It models request idempotency,
-- aggregate stock validation, and atomic stock deduction. The production RPC
-- remains unchanged and is separately responsible for sale/payment/ledger rows.
create function public.commit_pos_sale(
  p_business_id uuid, p_idempotency_key uuid, p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_branch_id uuid := (p_payload->>'branch_id')::uuid;
  v_saved_payload jsonb;
  v_result jsonb;
  v_item record;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not public.has_branch_module_access(p_business_id, v_branch_id, 'sales', 'create', 'create') then
    raise exception 'Sales create permission required';
  end if;

  insert into public.business_transaction_requests
    (business_id, operation, idempotency_key, request_payload, created_by)
  values (p_business_id, 'pos_sale', p_idempotency_key, p_payload, auth.uid())
  on conflict (business_id, operation, idempotency_key) do nothing;

  if not found then
    select r.request_payload, r.result into v_saved_payload, v_result
    from public.business_transaction_requests r
    where r.business_id=p_business_id and r.operation='pos_sale'
      and r.idempotency_key=p_idempotency_key
    for update;
    if v_saved_payload is distinct from p_payload then
      raise exception 'Idempotency key was already used for a different request';
    end if;
    if v_result is not null then return v_result; end if;
    raise exception 'Matching transaction is still being processed';
  end if;

  for v_item in
    select p.id, p.quantity, sum((x.item->>'quantity')::numeric) as requested
    from pg_catalog.jsonb_array_elements(p_payload->'items') x(item)
    join public.products p on p.id=(x.item->>'product_id')::uuid
      and p.business_id=p_business_id and p.branch_id=v_branch_id and p.is_active
    group by p.id, p.quantity
    order by p.id
  loop
    if v_item.quantity < v_item.requested then
      raise exception 'Insufficient stock for product %', v_item.id;
    end if;
  end loop;

  for v_item in
    select (x.item->>'product_id')::uuid as product_id,
           (x.item->>'quantity')::numeric as quantity
    from pg_catalog.jsonb_array_elements(p_payload->'items') x(item)
  loop
    update public.products
      set quantity = quantity - v_item.quantity
    where id=v_item.product_id and business_id=p_business_id and branch_id=v_branch_id;
  end loop;

  v_result := jsonb_build_object(
    'success', true,
    'sale_id', gen_random_uuid(),
    'invoice_number', 'TEST-' || replace(p_idempotency_key::text, '-', '')
  );
  update public.business_transaction_requests
    set result=v_result
  where business_id=p_business_id and operation='pos_sale'
    and idempotency_key=p_idempotency_key;
  return v_result;
end;
$function$;
