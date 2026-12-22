import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/20261222110000_cloud_stock_transfers_atomic.sql", import.meta.url), "utf8");
const permissionMigration = readFileSync(new URL("../migrations/20261222111000_restrict_stock_transfer_rpc_execute.sql", import.meta.url), "utf8");
const indexMigration = readFileSync(new URL("../migrations/20261222112000_stock_transfer_fk_indexes.sql", import.meta.url), "utf8");
const ui = readFileSync(new URL("../../src/StockTransfers.jsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../../src/supabase.js", import.meta.url), "utf8");

test("product identifiers are unique per branch, not globally across the business", () => {
  for (const oldIndex of [
    "products_business_code_unique",
    "products_business_barcode_unique",
    "products_business_sku_unique"
  ]) {
    assert.match(migration, new RegExp("drop index if exists public\\." + oldIndex));
  }
  for (const newIndex of [
    "products_business_branch_code_unique",
    "products_business_branch_barcode_unique",
    "products_business_branch_sku_unique"
  ]) {
    assert.ok(migration.includes(newIndex), "Missing branch-scoped unique index: " + newIndex);
  }
});

test("transfer ledger is business-scoped, idempotent and protected by RLS", () => {
  assert.match(migration, /create table public\.stock_transfers/i);
  assert.match(migration, /unique \(business_id, idempotency_key\)/i);
  assert.match(migration, /alter table public\.stock_transfers enable row level security/i);
  assert.match(migration, /is_business_admin\(business_id\)/);
  assert.match(migration, /v_user_id is null/);
  assert.match(migration, /stock_transfers_source_branch_fk/);
  assert.match(migration, /stock_transfers_destination_branch_fk/);
});

test("transfer RPC authenticates business admin, validates active branches and locks source/destination rows", () => {
  assert.match(migration, /v_user_id is null/);
  assert.match(migration, /is_business_admin\(p_business_id\)/);
  assert.match(migration, /both source and destination branches must be active/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /source branch does not have enough stock/i);
  assert.match(migration, /archived product with this item code/i);
});

test("product-code advisory lock is acquired before either product row lock", () => {
  const lockAt = migration.indexOf("p_business_id::text || ':product:' || v_product_code");
  const firstSourceLock = migration.indexOf("from public.products p", migration.indexOf("select p.code into v_product_code"));
  const sourceForUpdate = migration.indexOf("for update", firstSourceLock);
  assert.ok(lockAt >= 0, "Missing global business/item-code advisory lock");
  assert.ok(sourceForUpdate > lockAt, "Source row is locked before the global product-code lock");
  assert.match(migration, /pg_catalog\.pg_advisory_xact_lock/i);
});

test("source stock, destination stock and both stock movement entries are one transaction", () => {
  const transferFunction = migration.slice(migration.indexOf("create or replace function public.commit_stock_transfer"));
  assert.match(migration, /set quantity = v_source_new/i);
  assert.match(migration, /set quantity = v_destination_new/i);
  assert.equal((transferFunction.match(/insert into public\.stock_movements/gi) || []).length, 2);
  assert.match(transferFunction, /'system', v_source_previous, -p_quantity, v_source_new/i);
  assert.match(transferFunction, /'system', v_destination_previous, p_quantity, v_destination_new/i);
  assert.match(transferFunction, /insert into public\.stock_transfers/i);
});

test("stock movement audit suppression is private and cannot be bypassed with client GUCs", () => {
  assert.match(migration, /create table if not exists private\.stock_movement_suppressions/i);
  assert.match(migration, /revoke all on table private\.stock_movement_suppressions from public, anon, authenticated/i);
  assert.match(migration, /delete from private\.stock_movement_suppressions/i);
  assert.doesNotMatch(migration, /set_config\([^)]*skip_stock_movement/i);
  assert.match(migration, /has_branch_access\(target_business_id,target_branch_id,'edit'\)/);
  assert.match(migration, /drop function if exists public\.adjust_inventory_stock\(uuid,uuid,uuid,numeric,text,text,uuid\)/i);
  assert.match(permissionMigration, /revoke all on function public\.commit_stock_transfer/i);
  assert.match(permissionMigration, /grant execute on function public\.commit_stock_transfer/i);
  assert.match(indexMigration, /stock_transfers_source_branch_fk_idx/);
  assert.match(indexMigration, /stock_transfers_destination_branch_fk_idx/);
  assert.match(indexMigration, /stock_transfers_source_product_fk_idx/);
  assert.match(indexMigration, /stock_transfers_destination_product_fk_idx/);
});

test("cloud UI uses the server transfer RPC and never mutates browser-local stock", () => {
  assert.match(ui, /commitCloudStockTransfer/);
  assert.match(ui, /getCloudStockTransfers/);
  assert.doesNotMatch(ui, /getBranchData|saveBranchData|localStorage/);
  assert.match(api, /rest\/v1\/rpc\/commit_stock_transfer/);
  assert.match(api, /p_idempotency_key: idempotencyKey/);
  assert.match(ui, /Number\(amount\.toFixed\(3\)\) !== amount/);
});
