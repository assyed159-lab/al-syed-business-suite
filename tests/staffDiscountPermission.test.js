import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async path => readFile(new URL(path, import.meta.url), "utf8");

test("staff manual POS discounts are hidden unless the branch grants sales.discount", async () => {
  const app = await source("../src/App.jsx");
  const modern = await source("../src/Sales.jsx");
  const classic = await source("../src/SalesClassic.jsx");
  assert.match(app, /branchPermissions\.sales\?\.discount === true/);
  assert.match(app, /canDiscount=\{canDiscountSales\}/);
  for (const pos of [modern, classic]) {
    assert.match(pos, /canDiscount = false/);
    assert.match(pos, /\{canDiscount && \(/);
    assert.match(pos, /!canDiscount && discountAmount > 0/);
    assert.match(pos, /Staff account ko discount ki permission nahi hai/);
  }
});

test("staff cannot edit product prices or details without inventory.edit", async () => {
  const app = await source("../src/App.jsx");
  const inventory = await source("../src/Inventory.jsx");
  assert.match(app, /branchPermissions\.inventory\?\.edit === true/);
  assert.match(app, /canEditProducts=\{canEditInventoryProducts\}/);
  assert.match(inventory, /canEditProducts = false/);
  assert.match(inventory, /if \(!canEditProducts\)/);
  assert.match(inventory, /\{canEditProducts &&/);
});

test("database migration enforces server-side discount permission, not only UI hiding", async () => {
  const migration = await source("../supabase/migrations/20261223060000_sales_create_discount_permissions.sql");
  assert.match(migration, /v_discount > 0 and not public\.has_branch_module_access/);
  assert.match(migration, /Sales discount permission required/);
});

test("staff management warns owners not to share the unrestricted Admin login", async () => {
  const staffUi = await source("../src/UserManagement.jsx");
  assert.match(staffUi, /Owner\/Admin login share na karein/);
  assert.match(staffUi, /Apply Discount/);
});

test("new staff can create fixed-price POS sales but cannot discount or edit product prices by default", async () => {
  const staffUi = await source("../src/UserManagement.jsx");
  assert.match(staffUi, /sales:\s*\{\s*create: true,\s*discount: false/);
  assert.match(staffUi, /inventory:\s*\{\s*view: true,\s*create: false,\s*edit: false/);
});

test("branch permission changes fail closed while the selected branch is loading", async () => {
  const app = await source("../src/App.jsx");
  assert.match(app, /branchPermissionsState\.contextKey === branchPermissionContextKey/);
  assert.match(app, /setBranchPermissionsState\(\{ contextKey: branchPermissionContextKey, permissions: \{\} \}\)/);
});
