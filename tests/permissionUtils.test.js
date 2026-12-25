import test from "node:test";
import assert from "node:assert/strict";
import {
  PERMISSION_CATALOG,
  createEmptyPermissions,
  normalizeModulePermissions,
  hasModulePermission,
  listGrantedPermissions,
  normalizeBranchPermissions
} from "../src/permissionUtils.js";

test("empty permission document denies every known action", () => {
  const permissions = createEmptyPermissions();
  for (const [module, actions] of Object.entries(PERMISSION_CATALOG)) {
    for (const action of actions) assert.equal(hasModulePermission(permissions, module, action), false);
  }
});

test("only literal true grants a known module action", () => {
  const permissions = normalizeModulePermissions({
    sales: { view: true, create: "true", collect_payment: 1, discount: false },
    inventory: { adjust_stock: true },
    unknown_module: { root: true }
  });
  assert.equal(hasModulePermission(permissions, "sales", "view"), true);
  assert.equal(hasModulePermission(permissions, "sales", "create"), false);
  assert.equal(hasModulePermission(permissions, "sales", "collect_payment"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "adjust_stock"), true);
  assert.equal(hasModulePermission(permissions, "unknown_module", "root"), false);
});

test("legacy generic permissions are never promoted into sensitive module grants", () => {
  const permissions = normalizeModulePermissions({ view: true, create: true, edit: true, delete: true });
  assert.equal(hasModulePermission(permissions, "sales", "view"), false);
  assert.equal(hasModulePermission(permissions, "sales", "create"), false);
  assert.equal(hasModulePermission(permissions, "sales", "confirm_refund_payout"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "adjust_stock"), false);
});

test("malformed documents fail closed", () => {
  assert.deepEqual(listGrantedPermissions(null), []);
  assert.deepEqual(listGrantedPermissions([]), []);
  assert.deepEqual(listGrantedPermissions("invalid"), []);
  assert.deepEqual(listGrantedPermissions({ sales: null }), []);
});

test("unknown actions and missing actions are denied", () => {
  assert.equal(hasModulePermission({ sales: { view: true } }, "sales", "refund_everything"), false);
  assert.equal(hasModulePermission({ sales: { view: true } }, "sales", "create"), false);
});

test("granted permission listing is stable and contains only explicit grants", () => {
  const grants = listGrantedPermissions({
    sales: { view: true, collect_payment: true, discount: false },
    reports: { view: true, export: "true" }
  });
  assert.deepEqual(grants, [
    { module: "sales", action: "view" },
    { module: "sales", action: "collect_payment" },
    { module: "reports", action: "view" }
  ]);
});

import { createRolePermissionDefaults } from "../src/permissionUtils.js";

test("staff role template grants only basic operational access", () => {
  const permissions = createRolePermissionDefaults("staff");
  assert.equal(hasModulePermission(permissions, "sales", "view"), true);
  assert.equal(hasModulePermission(permissions, "sales", "create"), true);
  assert.equal(hasModulePermission(permissions, "inventory", "view"), true);
  assert.equal(hasModulePermission(permissions, "sales", "discount"), false);
  assert.equal(hasModulePermission(permissions, "cash_register", "approve"), false);
  assert.equal(hasModulePermission(permissions, "staff", "invite"), false);
});

test("manager template allows routine work but denies sensitive approvals", () => {
  const permissions = createRolePermissionDefaults("manager");
  assert.equal(hasModulePermission(permissions, "sales", "collect_payment"), true);
  assert.equal(hasModulePermission(permissions, "inventory", "adjust_stock"), true);
  assert.equal(hasModulePermission(permissions, "cash_register", "request_cash_out"), true);
  assert.equal(hasModulePermission(permissions, "cash_register", "approve"), false);
  assert.equal(hasModulePermission(permissions, "sales", "confirm_refund_payout"), false);
  assert.equal(hasModulePermission(permissions, "staff", "edit_permissions"), false);
  assert.equal(hasModulePermission(permissions, "backup", "restore"), false);
});

test("unknown and branch admin roles do not receive implicit grants", () => {
  assert.deepEqual(listGrantedPermissions(createRolePermissionDefaults("admin")), []);
  assert.deepEqual(listGrantedPermissions(createRolePermissionDefaults("unknown")), []);
});


test("branch permission normalization preserves legacy flags and separate inventory grants", () => {
  const permissions = normalizeBranchPermissions({
    view: true,
    create: true,
    edit: false,
    delete: false,
    inventory: { view: true, create: false, edit: true, adjust_stock: false }
  });
  assert.deepEqual(
    { view: permissions.view, create: permissions.create, edit: permissions.edit, delete: permissions.delete },
    { view: true, create: true, edit: false, delete: false }
  );
  assert.equal(hasModulePermission(permissions, "inventory", "view"), true);
  assert.equal(hasModulePermission(permissions, "inventory", "edit"), true);
  assert.equal(hasModulePermission(permissions, "inventory", "create"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "adjust_stock"), false);
});

test("legacy-only branch permission documents do not grant module actions", () => {
  const permissions = normalizeBranchPermissions({ view: true, create: true, edit: true, delete: true });
  assert.equal(permissions.view, true);
  assert.equal(hasModulePermission(permissions, "inventory", "view"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "edit"), false);
  assert.equal(hasModulePermission(permissions, "sales", "create"), false);
});


test("branch normalization rejects unknown modules, unknown actions, and non-boolean grants", () => {
  const permissions = normalizeBranchPermissions({
    view: true,
    inventory: {
      view: true,
      adjust_stock: "true",
      transfer_stock: true
    },
    unknown_module: { view: true },
    __proto__: { admin: true }
  });
  assert.equal(permissions.view, true);
  assert.equal(hasModulePermission(permissions, "inventory", "view"), true);
  assert.equal(hasModulePermission(permissions, "inventory", "adjust_stock"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "transfer_stock"), false);
  assert.equal(hasModulePermission(permissions, "unknown_module", "view"), false);
});

test("explicit nested inventory deny remains distinct from legacy allow", () => {
  const permissions = normalizeBranchPermissions({
    view: true,
    create: true,
    edit: true,
    delete: true,
    inventory: { view: false, create: false, edit: false, delete: false, adjust_stock: false }
  });
  assert.equal(permissions.view, true);
  for (const action of PERMISSION_CATALOG.inventory) {
    assert.equal(hasModulePermission(permissions, "inventory", action), false);
  }
});

test("malformed branch permission input preserves no accidental grants", () => {
  for (const input of [null, [], "invalid", 42]) {
    const permissions = normalizeBranchPermissions(input);
    for (const action of ["view", "create", "edit", "delete"]) {
      assert.equal(permissions[action], false);
    }
    assert.deepEqual(listGrantedPermissions(permissions), []);
  }
});


test("inherited object properties cannot grant legacy or module permissions", () => {
  const inherited = {
    view: true,
    inventory: { view: true, edit: true, adjust_stock: true }
  };
  const permissions = normalizeBranchPermissions(Object.create(inherited));
  assert.equal(permissions.view, false);
  assert.equal(hasModulePermission(permissions, "inventory", "view"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "edit"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "adjust_stock"), false);
});

test("inherited action properties inside a module cannot grant permissions", () => {
  const inventory = Object.create({ view: true, adjust_stock: true });
  inventory.edit = true;
  const permissions = normalizeBranchPermissions({ inventory });
  assert.equal(hasModulePermission(permissions, "inventory", "view"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "adjust_stock"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "edit"), true);
});

test("cash movement approval and rejection are not staff-grantable permissions", () => {
  assert.equal(PERMISSION_CATALOG.cash_register.includes("approve"), false);
  assert.equal(PERMISSION_CATALOG.cash_register.includes("reject"), false);
  const legacyAttempt = normalizeModulePermissions({
    cash_register: { view: true, request_cash_in: true, approve: true, reject: true }
  });
  assert.equal(hasModulePermission(legacyAttempt, "cash_register", "approve"), false);
  assert.equal(hasModulePermission(legacyAttempt, "cash_register", "reject"), false);
});
