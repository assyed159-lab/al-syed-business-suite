-- Atomic, cloud-backed stock transfers between branches.
-- Product identifiers become unique per branch so the same SKU can exist in
-- more than one branch while preserving uniqueness inside each branch.

drop index if exists public.products_business_code_unique;
drop index if exists public.products_business_barcode_unique;
drop index if exists public.products_business_sku_unique;

create unique index products_business_branch_code_unique
  on public.products (business_id, branch_id, code)
  where branch_id is not null and code is not null and code <> '';

create unique index products_business_branch_barcode_unique
  on public.products (business_id, branch_id, lower(barcode))
  where branch_id is not null and barcode is not null and btrim(barcode) <> '';

create unique index products_business_branch_sku_unique
  on public.products (business_id, branch_id, lower(sku))
  where branch_id is not null and sku is not null and btrim(sku) <> '';

-- Preserve uniqueness for any legacy product that is not assigned to a branch.
create unique index products_business_unassigned_code_unique
  on public.products (business_id, code)
  where branch_id is null and code is not null and code <> '';

create unique index products_business_unassigned_barcode_unique
  on public.products (business_id, lower(barcode))
  where branch_id is null and barcode is not null and btrim(barcode) <> '';

create unique index products_business_unassigned_sku_unique
  on public.products (business_id, lower(sku))
  where branch_id is null and sku is not null and btrim(sku) <> '';

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  source_branch_id uuid not null,
  destination_branch_id uuid not null,
  source_product_id uuid not null,
  destination_product_id uuid not null,
  product_name text not null,
  product_code text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  source_previous_quantity numeric(14,3) not null check (source_previous_quantity >= 0),
  source_new_quantity numeric(14,3) not null check (source_new_quantity >= 0),
  destination_previous_quantity numeric(14,3) not null check (destination_previous_quantity >= 0),
  destination_new_quantity numeric(14,3) not null check (destination_new_quantity >= 0),
  note text,
  idempotency_key uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint stock_transfers_different_branches check (source_branch_id <> destination_branch_id),
  constraint stock_transfers_source_math check (source_new_quantity = source_previous_quantity - quantity),
  constraint stock_transfers_destination_math check (destination_new_quantity = destination_previous_quantity + quantity),
  constraint stock_transfers_business_idempotency_unique unique (business_id, idempotency_key),
  constraint stock_transfers_source_branch_fk foreign key (source_branch_id, business_id)
    references public.branches(id, business_id),
  constraint stock_transfers_destination_branch_fk foreign key (destination_branch_id, business_id)
    references public.branches(id, business_id),
  constraint stock_transfers_source_product_fk foreign key (business_id, source_product_id)
    references public.products(business_id, id),
  constraint stock_transfers_destination_product_fk foreign key (business_id, destination_product_id)
    references public.products(business_id, id)
);

create index stock_transfers_business_created_idx
  on public.stock_transfers (business_id, created_at desc);

create index stock_transfers_source_branch_idx
  on public.stock_transfers (business_id, source_branch_id, created_at desc);

create index stock_transfers_destination_branch_idx
  on public.stock_transfers (business_id, destination_branch_id, created_at desc);

alter table public.stock_transfers enable row level security;

drop policy if exists "Business admins can view stock transfers" on public.stock_transfers;
create policy "Business admins can view stock transfers"
  on public.stock_transfers for select to authenticated
  using (public.is_business_admin(business_id));

revoke all on table public.stock_transfers from public, anon, authenticated;
grant select on table public.stock_transfers to authenticated;

create or replace function public.commit_stock_transfer(
  p_business_id uuid,
  p_source_branch_id uuid,
  p_destination_branch_id uuid,
  p_source_product_id uuid,
  p_quantity numeric,
  p_note text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_source public.products%rowtype;
  v_destination public.products%rowtype;
  v_existing public.stock_transfers%rowtype;
  v_transfer public.stock_transfers%rowtype;
  v_source_previous numeric(14,3);
  v_source_new numeric(14,3);
  v_destination_previous numeric(14,3);
  v_destination_new numeric(14,3);
  v_note text := pg_catalog.btrim(coalesce(p_note, ''));
  v_product_code text;
  v_transfer_out_key uuid := gen_random_uuid();
  v_transfer_in_key uuid := gen_random_uuid();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_source_branch_id is null
     or p_destination_branch_id is null or p_source_product_id is null
     or p_idempotency_key is null then
    raise exception 'Required stock transfer details are missing';
  end if;
  if p_source_branch_id = p_destination_branch_id then
    raise exception 'Source and destination branches must be different';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 999999 then
    raise exception 'Transfer quantity must be a positive valid amount';
  end if;
  if pg_catalog.length(v_note) > 500 then
    raise exception 'Transfer note is too long';
  end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business admin can transfer stock between branches';
  end if;

  select * into v_existing
  from public.stock_transfers
  where business_id = p_business_id
    and idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing.source_branch_id <> p_source_branch_id
       or v_existing.destination_branch_id <> p_destination_branch_id
       or v_existing.source_product_id <> p_source_product_id
       or v_existing.quantity <> p_quantity
       or coalesce(v_existing.note, '') <> v_note then
      raise exception 'Idempotency key was already used for a different stock transfer';
    end if;
    return jsonb_build_object(
      'success', true,
      'replayed', true,
      'transfer_id', v_existing.id,
      'source_product_id', v_existing.source_product_id,
      'destination_product_id', v_existing.destination_product_id,
      'quantity', v_existing.quantity,
      'source_new_quantity', v_existing.source_new_quantity,
      'destination_new_quantity', v_existing.destination_new_quantity
    );
  end if;

  if not exists (
    select 1 from public.branches b
    where b.id = p_source_branch_id
      and b.business_id = p_business_id
      and b.is_active = true
  ) or not exists (
    select 1 from public.branches b
    where b.id = p_destination_branch_id
      and b.business_id = p_business_id
      and b.is_active = true
  ) then
    raise exception 'Both source and destination branches must be active in this business';
  end if;

  select * into v_source
  from public.products p
  where p.id = p_source_product_id
    and p.business_id = p_business_id
    and p.branch_id = p_source_branch_id
    and p.is_active = true
  for update;

  if not found then
    raise exception 'Active source product was not found in the selected branch';
  end if;

  if v_source.quantity < p_quantity then
    raise exception 'Source branch does not have enough stock';
  end if;

  v_product_code := pg_catalog.btrim(coalesce(v_source.code, ''));
  if v_product_code = '' then
    raise exception 'Product item code is required for a safe branch transfer';
  end if;

  select * into v_destination
  from public.products p
  where p.business_id = p_business_id
    and p.branch_id = p_destination_branch_id
    and p.code = v_product_code
  for update;

  if not found then
    if v_source.barcode is not null and exists (
      select 1 from public.products p
      where p.business_id = p_business_id
        and p.branch_id = p_destination_branch_id
        and lower(p.barcode) = lower(v_source.barcode)
        and p.is_active = true
    ) then
      raise exception 'Destination branch already uses this barcode for a different item code';
    end if;
    if v_source.sku is not null and exists (
      select 1 from public.products p
      where p.business_id = p_business_id
        and p.branch_id = p_destination_branch_id
        and lower(p.sku) = lower(v_source.sku)
        and p.is_active = true
    ) then
      raise exception 'Destination branch already uses this SKU for a different item code';
    end if;

    insert into public.products (
      business_id, branch_id, category_id, name, code, barcode, sku,
      purchase_price, sale_price, quantity, minimum_stock, is_active,
      created_at, updated_at
    ) values (
      p_business_id, p_destination_branch_id, v_source.category_id,
      v_source.name, v_source.code, v_source.barcode, v_source.sku,
      v_source.purchase_price, v_source.sale_price, 0,
      v_source.minimum_stock, true, pg_catalog.now(), pg_catalog.now()
    )
    returning * into v_destination;
  elsif not v_destination.is_active then
    raise exception 'Destination branch has an archived product with this item code; restore it before transfer';
  end if;

  v_source_previous := v_source.quantity;
  v_source_new := v_source_previous - p_quantity;
  v_destination_previous := v_destination.quantity;
  v_destination_new := v_destination_previous + p_quantity;

  perform pg_catalog.set_config('app.skip_stock_movement_trigger', 'true', true);

  update public.products
  set quantity = v_source_new, updated_at = pg_catalog.now()
  where id = v_source.id and business_id = p_business_id and branch_id = p_source_branch_id;

  update public.products
  set quantity = v_destination_new, updated_at = pg_catalog.now()
  where id = v_destination.id and business_id = p_business_id and branch_id = p_destination_branch_id;

  insert into public.stock_movements (
    business_id, branch_id, product_id, product_name, product_code,
    movement_type, previous_quantity, quantity_change, new_quantity,
    reason, idempotency_key, created_by
  ) values (
    p_business_id, p_source_branch_id, v_source.id, v_source.name, v_source.code,
    'system', v_source_previous, -p_quantity, v_source_new,
    'Stock transfer to branch ' || p_destination_branch_id::text,
    v_transfer_out_key, v_user_id
  );

  insert into public.stock_movements (
    business_id, branch_id, product_id, product_name, product_code,
    movement_type, previous_quantity, quantity_change, new_quantity,
    reason, idempotency_key, created_by
  ) values (
    p_business_id, p_destination_branch_id, v_destination.id, v_destination.name, v_destination.code,
    'system', v_destination_previous, p_quantity, v_destination_new,
    'Stock transfer from branch ' || p_source_branch_id::text,
    v_transfer_in_key, v_user_id
  );

  insert into public.stock_transfers (
    business_id, source_branch_id, destination_branch_id,
    source_product_id, destination_product_id, product_name, product_code,
    quantity, source_previous_quantity, source_new_quantity,
    destination_previous_quantity, destination_new_quantity,
    note, idempotency_key, created_by
  ) values (
    p_business_id, p_source_branch_id, p_destination_branch_id,
    v_source.id, v_destination.id, v_source.name, v_product_code,
    p_quantity, v_source_previous, v_source_new,
    v_destination_previous, v_destination_new,
    nullif(v_note, ''), p_idempotency_key, v_user_id
  )
  returning * into v_transfer;

  return jsonb_build_object(
    'success', true,
    'replayed', false,
    'transfer_id', v_transfer.id,
    'source_product_id', v_source.id,
    'destination_product_id', v_destination.id,
    'quantity', p_quantity,
    'source_new_quantity', v_source_new,
    'destination_new_quantity', v_destination_new
  );
end;
$function$;

revoke all on function public.commit_stock_transfer(uuid,uuid,uuid,uuid,numeric,text,uuid)
  from public, anon;
grant execute on function public.commit_stock_transfer(uuid,uuid,uuid,uuid,numeric,text,uuid)
  to authenticated;
