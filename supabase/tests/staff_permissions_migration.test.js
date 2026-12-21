import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationPath = resolve(here, '../migrations/20261221080000_staff_module_permissions.sql');
const sql = readFileSync(migrationPath, 'utf8');

test('branch access requires explicit nested module.action grants', () => {
  assert.match(sql, /position\('\.' in p_permission\)\s*>\s*0/);
  assert.match(sql, /bm\.permissions\s*#>>\s*string_to_array\(p_permission, '\.'\)/);
  assert.match(sql, /else\s+false\s+end/s);
});

test('staff permission assignment validates modules, actions and boolean values', () => {
  assert.match(sql, /Unknown permission module or invalid module permissions/);
  assert.match(sql, /Unknown permission action or non-boolean grant/);
  assert.match(sql, /Branch view permission is required for staff access/);
  assert.match(sql, /Active branch not found in this business/);
});

test('branch membership writes are restricted to validated RPCs', () => {
  assert.match(sql, /drop policy if exists "Business admins can create branch assignments"/i);
  assert.match(sql, /drop policy if exists "Business admins can update branch assignments"/i);
  assert.match(sql, /revoke insert, update, delete on table public\.branch_memberships from public, anon, authenticated/i);
  assert.match(sql, /Authenticated users still have direct branch membership write privileges/);
  assert.match(sql, /update_branch_staff_membership/);
});

test('RLS migration maps business tables to module-specific grants', () => {
  for (const table of [
    'branches', 'cash_ledger_entries', 'cash_register_closings',
    'cash_register_transactions', 'customer_store_credit_transactions',
    'customer_store_credits', 'customers', 'expenses', 'products',
    'stock_movements', 'purchase_items', 'purchases', 'sale_items',
    'sale_payments', 'sales', 'sales_exchange_items', 'sales_exchanges',
    'sales_return_items', 'sales_returns', 'supplier_payment_allocations',
    'supplier_payment_events', 'suppliers', 'voucher_redemptions', 'vouchers'
  ]) {
    assert.match(sql, new RegExp(`when '${table}' then '`), `Missing RLS module mapping for ${table}`);
  }
});

test('transaction RPC migration contains action-specific permission checks', () => {
  for (const permission of [
    'sales.create', 'sales.discount', 'sales.create_return',
    'sales.create_exchange', 'sales.confirm_refund_payout',
    'inventory.create', 'inventory.edit', 'inventory.delete',
    'inventory.adjust_stock', 'purchases.create',
    'customers.create', 'customers.edit', 'customers.collect_payment',
    'customers.issue_store_credit', 'customers.redeem_store_credit',
    'suppliers.record_supplier_payment', 'expenses.create',
    'cash_register.view', 'cash_register.opening_balance',
    'cash_register.close_day', 'cash_register.request_cash_in',
    'cash_register.request_cash_out', 'vouchers.redeem'
  ]) {
    assert.ok(sql.includes(permission), `Missing expected permission ${permission}`);
  }
});

test('migration has database-side assertions against generic legacy grants', () => {
  assert.match(sql, /Generic branch permission remained in function/);
  assert.match(sql, /Expected permission check .* was not installed in function/);
  assert.match(sql, /No module permission mapping for RLS table/);
});

test('failed staff assignment attempts to cancel the pending Auth invitation', async () => {
  const edgePath = resolve(here, '../functions/invite-branch-staff/index.ts');
  const edge = readFileSync(edgePath, 'utf8');
  const failureIndex = edge.indexOf('if (assignmentError || assignment?.success !== true)');
  assert.notEqual(failureIndex, -1, 'Missing assignment failure handling');
  const failureBlock = edge.slice(failureIndex, edge.indexOf('return json(200', failureIndex));
  assert.match(failureBlock, /auth\.admin\.deleteUser\(invited\.user\.id\)/);
  assert.match(failureBlock, /pending Auth invitation was cancelled/);
  assert.match(failureBlock, /could not be removed/);
});


test('staff invitation rejects disallowed origins and requires an authenticated business admin', () => {
  const edgePath = resolve(here, '../functions/invite-branch-staff/index.ts');
  const edge = readFileSync(edgePath, 'utf8');
  assert.match(edge, /if \(!allowedOrigins\.length \|\| !originAllowed\)/);
  assert.match(edge, /Authorization.*Bearer/);
  assert.match(edge, /callerClient\.auth\.getUser\(token\)/);
  assert.match(edge, /callerClient\.rpc\("is_business_admin"/);
  assert.ok(
    edge.indexOf('callerClient.rpc("is_business_admin"') < edge.indexOf('auth.admin.inviteUserByEmail'),
    'Business-admin authorization must happen before creating an invitation'
  );
});

test('staff invitation requires an active branch and branch-view permission before inviting', () => {
  const edgePath = resolve(here, '../functions/invite-branch-staff/index.ts');
  const edge = readFileSync(edgePath, 'utf8');
  assert.match(edge, /permissions\.branches\?\.view !== true/);
  assert.match(edge, /\.eq\("is_active", true\)/);
  assert.ok(
    edge.indexOf('permissions.branches?.view !== true') < edge.indexOf('auth.admin.inviteUserByEmail'),
    'Branch-view permission must be validated before creating an invitation'
  );
  assert.ok(
    edge.indexOf('.eq("is_active", true)') < edge.indexOf('auth.admin.inviteUserByEmail'),
    'The target branch must be confirmed active before creating an invitation'
  );
});


test('frontend, invitation function and both SQL RPC validators share one permission catalogue', async () => {
  const { PERMISSION_CATALOG } = await import('../../src/permissionUtils.js');
  const edgePath = resolve(here, '../functions/invite-branch-staff/index.ts');
  const edge = readFileSync(edgePath, 'utf8');

  function parseCatalog(source, startMarker, endMarker) {
    const start = source.indexOf(startMarker);
    assert.notEqual(start, -1, `Missing catalogue marker: ${startMarker}`);
    const end = source.indexOf(endMarker, start);
    assert.notEqual(end, -1, `Missing catalogue end marker: ${endMarker}`);
    const block = source.slice(start, end);
    const entries = [...block.matchAll(/^\\s*"?([a-z_]+)"?:\\s*\\[([^\\]]*)\\]/gm)];
    assert.ok(entries.length > 0, 'Permission catalogue must contain module entries');
    return Object.fromEntries(entries.map(([, module, actions]) => [
      module,
      [...actions.matchAll(/"([^"]+)"/g)].map(([, action]) => action)
    ]));
  }

  const expected = Object.fromEntries(
    Object.entries(PERMISSION_CATALOG).map(([module, actions]) => [module, [...actions]])
  );
  const edgeCatalog = parseCatalog(
    edge,
    'const permissionCatalog: Record<string, string[]> = {',
    '\\n  };'
  );

  const sqlCatalogs = [...sql.matchAll(/v_allowed jsonb := '([\\s\\S]*?)'::jsonb/g)];
  assert.equal(sqlCatalogs.length, 2, 'Both SQL RPC validators must define the allowlist');
  const parsedSqlCatalogs = sqlCatalogs.map(([, json]) => JSON.parse(json));

  const normalize = (catalog) => Object.fromEntries(
    Object.entries(catalog).sort(([a], [b]) => a.localeCompare(b))
      .map(([module, actions]) => [module, [...actions].sort()])
  );
  assert.deepEqual(normalize(edgeCatalog), normalize(expected), 'Edge Function catalogue differs from frontend');
  for (const catalog of parsedSqlCatalogs) {
    assert.deepEqual(normalize(catalog), normalize(expected), 'SQL RPC catalogue differs from frontend');
  }
});
