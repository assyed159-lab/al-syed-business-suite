-- Cover stock transfer foreign keys and keep branch history indexes useful.
drop index if exists public.stock_transfers_source_branch_idx;
drop index if exists public.stock_transfers_destination_branch_idx;

create index stock_transfers_source_branch_idx
  on public.stock_transfers (source_branch_id, business_id, created_at desc);

create index stock_transfers_destination_branch_idx
  on public.stock_transfers (destination_branch_id, business_id, created_at desc);

create index stock_transfers_source_product_fk_idx
  on public.stock_transfers (business_id, source_product_id);

create index stock_transfers_destination_product_fk_idx
  on public.stock_transfers (business_id, destination_product_id);
