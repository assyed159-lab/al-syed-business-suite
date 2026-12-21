-- Extend cloud product records for the existing Inventory fields.
alter table public.products
  add column if not exists barcode text,
  add column if not exists sku text,
  add column if not exists minimum_stock integer not null default 5;

alter table public.products
  drop constraint if exists products_minimum_stock_nonnegative;
alter table public.products
  add constraint products_minimum_stock_nonnegative check (minimum_stock >= 0);

create unique index if not exists products_business_barcode_unique
  on public.products (business_id, lower(barcode))
  where barcode is not null and btrim(barcode) <> '';

create unique index if not exists products_business_sku_unique
  on public.products (business_id, lower(sku))
  where sku is not null and btrim(sku) <> '';

create unique index if not exists product_categories_business_name_unique
  on public.product_categories (business_id, lower(btrim(name)));
