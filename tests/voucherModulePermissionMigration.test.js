import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/20261228110000_voucher_module_permission_enforcement.sql", import.meta.url), "utf8");
const ui = readFileSync(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");
const invitation = readFileSync(new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url), "utf8");
const permissions = readFileSync(new URL("../src/permissionUtils.js", import.meta.url), "utf8");
const postgres = readFileSync(new URL("../supabase/tests/inventory_permissions_postgres.test.sql", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const voucherScreen = readFileSync(new URL("../src/Vouchers.jsx", import.meta.url), "utf8");

test("voucher table reads and writes require exact branch-scoped module actions", () => {
  for (const action of ["view", "create", "edit", "delete"]) {
    assert.ok(migration.includes(`'vouchers', '${action}'`) || migration.includes(`'vouchers', '${action}'`), `Missing vouchers.${action} policy`);
  }
  assert.match(migration, /Voucher module view permits scoped reads/);
  assert.match(migration, /Voucher module create permits inserts/);
  assert.match(migration, /Voucher module edit permits updates/);
  assert.match(migration, /Voucher module delete permits deletes/);
  assert.match(migration, /public\.is_business_admin\(business_id\)/);
});

test("POS voucher redemption requires vouchers.redeem independently of sales.create", () => {
  assert.match(migration, /has_branch_module_access\(p_business_id, v_branch_id, ''vouchers'', ''redeem'', null\)/);
  assert.match(migration, /Voucher redeem permission required/);
  assert.match(postgres, /Unexpected voucher redemption without vouchers\.redeem/);
  assert.match(postgres, /Explicit vouchers\.redeem grant was not honored/);
});

test("trusted staff provisioning validates and persists only known voucher actions", () => {
  for (const action of ["view", "create", "edit", "delete", "redeem"]) assert.ok(migration.includes(`''${action}''`));
  assert.match(migration, /Invalid Voucher permission/);
  assert.match(migration, /jsonb_build_object\(''vouchers'',v_vouchers\)/);
  assert.match(postgres, /Unexpected acceptance of unknown voucher permission/);
});

test("staff invitation and permission editor expose voucher actions with default-deny controls", () => {
  for (const action of ["view", "create", "edit", "delete", "redeem"]) {
    assert.ok(invitation.includes(`"${action}"`));
    assert.ok(ui.includes(`"${action}"`));
  }
  assert.match(ui, /vouchers: \{ view: false, create: false, edit: false, delete: false, redeem: false \}/);
  assert.match(ui, /Voucher permissions/);
  assert.match(app, /canViewVouchers = isAdmin \|\| branchPermissions\.vouchers\?\.view === true/);
  assert.match(app, /canCreateVouchers/);
  assert.match(app, /canEditVouchers/);
  assert.match(app, /canDeleteVouchers/);
  assert.match(voucherScreen, /if \(editingId \? !canEdit : !canCreate\)/);
  assert.match(voucherScreen, /\{canEdit && <button onClick=\{\(\) => edit\(item\)\}/);
  assert.match(voucherScreen, /\{canDelete && <button onClick=\{\(\) => remove\(item\)\}/);
  assert.match(permissions, /vouchers: \["view", "create", "edit", "delete", "redeem"\]/);
});


test("both POS layouts hide voucher redemption and do not load voucher data without vouchers.redeem", () => {
  const modern = readFileSync(new URL("../src/Sales.jsx", import.meta.url), "utf8");
  const classic = readFileSync(new URL("../src/SalesClassic.jsx", import.meta.url), "utf8");
  assert.match(app, /canRedeemVoucher=\{isAdmin \|\| branchPermissions\.vouchers\?\.redeem === true\}/);
  for (const source of [modern, classic]) {
    assert.match(source, /canRedeemVoucher = false/);
    assert.match(source, /if \(!canRedeemVoucher\).*voucher redeem karne ki permission nahi hai/s);
    assert.match(source, /\{canRedeemVoucher && <>/);
    assert.match(source, /\[branchId, canRedeemVoucher\]/);
    assert.match(source, /canRedeemVoucher \? getCloudBranchVouchers/);
  }
});

test("revoking vouchers.redeem clears any previously applied POS voucher", () => {
  for (const path of ["../src/Sales.jsx", "../src/SalesClassic.jsx"]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    const guard = source.indexOf("if (!canRedeemVoucher) {");
    assert.notEqual(guard, -1, "Missing fail-closed permission revocation guard");
    const clearCode = source.indexOf('setVoucherCode("");', guard);
    const clearApplied = source.indexOf("setAppliedVoucher(null);", guard);
    const clearMessage = source.indexOf('setVoucherMessage("");', guard);
    assert.ok(clearCode > guard && clearApplied > clearCode && clearMessage > clearApplied,
      "Revoking voucher permission must clear code, applied voucher and message");
  }
});
