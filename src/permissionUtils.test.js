import test from "node:test";
import assert from "node:assert/strict";
import {
  PERMISSION_CATALOG,
  createEmptyPermissions,
  normalizeModulePermissions,
  hasModulePermission,
  createRolePermissionDefaults
} from "./permissionUtils.js";

test("empty permission matrix denies every known action", () => {
  const permissions = createEmptyPermissions();
  for (const [module, actions] of Object.entries(PERMISSION_CATALOG)) {
    for (const action of actions) {
      assert.equal(hasModulePermission(permissions, module, action), false);
    }
  }
});

test("normalization accepts only explicit boolean grants", () => {
  const permissions = normalizeModulePermissions({
    sales: { view: true, create: "true", discount: 1, unknown: true },
    inventory: { view: false, adjust_stock: true },
    unknown_module: { view: true }
  });
  assert.equal(permissions.sales.view, true);
  assert.equal(permissions.sales.create, false);
  assert.equal(permissions.sales.discount, false);
  assert.equal(permissions.inventory.adjust_stock, true);
  assert.equal(Object.hasOwn(permissions, "unknown_module"), false);
});

test("role templates are limited to their explicit starter grants", () => {
  const staff = createRolePermissionDefaults("staff");
  assert.equal(staff.dashboard.view, true);
  assert.equal(staff.branches.view, true);
  assert.equal(staff.sales.create, true);
  assert.equal(staff.inventory.delete, false);
  assert.equal(staff.cash_register.request_cash_out, false);
  assert.equal(staff.cash_register.opening_balance, false);
  assert.equal(staff.cash_register.close_day, false);
  assert.equal(staff.customers.collect_payment, false);

  const manager = createRolePermissionDefaults("manager");
  assert.equal(manager.reports.view, true);
  assert.equal(manager.cash_register.request_cash_out, true);
  assert.equal(manager.cash_register.opening_balance, false);
  assert.equal(manager.cash_register.close_day, false);
});

test("legacy flat permission grants are never promoted to module grants", () => {
  const permissions = normalizeModulePermissions({
    view: true,
    create: true,
    edit: true,
    delete: true
  });
  assert.equal(hasModulePermission(permissions, "sales", "view"), false);
  assert.equal(hasModulePermission(permissions, "sales", "create"), false);
  assert.equal(hasModulePermission(permissions, "inventory", "edit"), false);
});

test("cash opening and closing permissions are explicitly grantable but not defaulted", () => {
  assert.ok(PERMISSION_CATALOG.cash_register.includes("opening_balance"));
  assert.ok(PERMISSION_CATALOG.cash_register.includes("close_day"));
  const grants = { cash_register: { opening_balance: true, close_day: true } };
  assert.equal(hasModulePermission(grants, "cash_register", "opening_balance"), true);
  assert.equal(hasModulePermission(grants, "cash_register", "close_day"), true);
  assert.equal(createRolePermissionDefaults("manager").cash_register.opening_balance, false);
  assert.equal(createRolePermissionDefaults("manager").cash_register.close_day, false);
});

test("unknown modules and actions are always denied", () => {
  assert.equal(hasModulePermission({ sales: { view: true } }, "admin", "all"), false);
  assert.equal(hasModulePermission({ sales: { view: true } }, "sales", "refund_anything"), false);
});
