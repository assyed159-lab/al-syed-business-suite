import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../migrations/20261221100000_cloud_stock_transfers.sql', import.meta.url), 'utf8');
const hardening = readFileSync(new URL('../migrations/20261221110000_harden_stock_movement_audit_suppression.sql', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../../src/StockTransfers.jsx', import.meta.url), 'utf8');
const api = readFileSync(new URL('../../src/supabase.js', import.meta.url), 'utf8');

test('product identifiers are unique per branch, not globally across the business', () => {
  for (const oldIndex of [
    'products_business_code_unique',
    'products_business_barcode_unique',
    'products_business_sku_unique'
  ]) {
    assert.match(migration, new RegExp('drop index if exists public\\.' + oldIndex));
  }
  for (const newIndex of [
    'products_business_branch_code_unique',
    'products_business_branch_barcode_unique',
    'products_business_branch_sku_unique'
  ]) {
    assert.ok(migration.includes(newIndex), 'Missing branch-scoped unique index: ' + newIndex);
  }
});

test('transfer ledger is business-scoped, idempotent and protected by RLS', () => {
  assert.match(migration, /create table public\.stock_transfers/i);
  assert.match(migration, /unique \(business_id, idempotency_key\)/i);
  assert.match(migration, /alter table public\.stock_transfers enable row level security/i);
  assert.match(migration, /is_business_admin\(business_id\)/);
  assert.match(migration, /v_user_id is null/);
  assert.match(migration, /v_user_id is null/);
});

test('transfer RPC authenticates business admin and locks both branch products', () => {
  assert.match(migration, /v_user_id is null/);
  assert.match(migration, /is_business_admin\(p_business_id\)/);
  assert.match(migration, /both source and destination branches must be active/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /source branch does not have enough stock/i);
  assert.match(migration, /archived product with this item code/i);
});

test('source stock, destination stock and both stock movement entries are one transaction', () => {
  assert.match(migration, /set quantity = v_source_new/i);
  assert.match(migration, /set quantity = v_destination_new/i);
  assert.equal((migration.match(/insert into public\.stock_movements/gi) || []).length, 2);
  assert.match(migration, /'system', v_source_previous, -p_quantity, v_source_new/i);
  assert.match(migration, /'system', v_destination_previous, p_quantity, v_destination_new/i);
  assert.match(migration, /insert into public\.stock_transfers/i);
});

test('cloud UI uses the server transfer RPC and no longer mutates browser-local stock', () => {
  assert.match(ui, /commitCloudStockTransfer/);
  assert.match(ui, /getCloudStockTransfers/);
  assert.doesNotMatch(ui, /getBranchData|saveBranchData|localStorage/);
  assert.match(api, /rest\/v1\/rpc\/commit_stock_transfer/);
  assert.match(api, /p_idempotency_key: idempotencyKey/);
});


test('stock movement audit suppression is private and cannot be bypassed with a client GUC', () => {
  assert.match(hardening, /create table if not exists private\.stock_movement_suppressions/i);
  assert.match(hardening, /revoke all on table private\.stock_movement_suppressions from public, anon, authenticated/i);
  assert.match(hardening, /delete from private\.stock_movement_suppressions/i);
  assert.doesNotMatch(hardening, /set_config\([^)]*skip_stock_movement/i);
  assert.match(hardening, /inventory\.adjust_stock/);
});

test('stock transfer serializes duplicate idempotency keys and destination item creation', () => {
  assert.match(hardening, /Transfer quantity supports up to three decimal places/);
  assert.match(hardening, /pg_advisory_xact_lock/i);
  assert.match(hardening, /hashtextextended\(p_business_id::text \|\| ':' \|\| p_idempotency_key::text/i);
  assert.match(hardening, /p_destination_branch_id::text \|\| ':' \|\| v_product_code/i);
});
