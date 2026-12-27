import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const cashRegister = await readFile(new URL("../src/CashRegister.jsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const userManagement = await readFile(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");
const permissionsMigration = await readFile(new URL("../supabase/migrations/20261223110000_consolidated_staff_module_permissions.sql", import.meta.url), "utf8");
const postgresTests = await readFile(new URL("../supabase/tests/inventory_permissions_postgres.test.sql", import.meta.url), "utf8");

test("Cash Register staff approval and rejection UI follows separate branch grants", () => {
  assert.match(cashRegister, /canApprove = isAdmin \|\| branchPermissions\.cash_register\?\.approve === true/);
  assert.match(cashRegister, /canReject = isAdmin \|\| branchPermissions\.cash_register\?\.reject === true/);
  assert.match(cashRegister, /status === "approved" && !canApprove/);
  assert.match(cashRegister, /status === "rejected" && !canReject/);
  assert.match(cashRegister, /\{canApprove && <button/);
  assert.match(cashRegister, /\{canReject && <button/);
});

test("Cash Register approval and rejection remain database-enforced against the request branch", () => {
  assert.match(permissionsMigration, /case when p_status=''approved'' then ''approve'' else ''reject'' end/);
  assert.match(permissionsMigration, /c\.branch_id/);
  assert.match(postgresTests, /Unexpected approval without cash_register\.approve/);
  assert.match(postgresTests, /Unexpected rejection without cash_register\.reject/);
});

test("Cash Register stays in staff navigation and User Management has separate review grants", () => {
  assert.match(app, /"Cash Register"/);
  for (const action of ["approve", "reject"]) {
    assert.ok(userManagement.includes('["' + action + '", '));
  }
});
