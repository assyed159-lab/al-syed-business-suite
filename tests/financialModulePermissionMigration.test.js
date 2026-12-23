import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
 new URL("../supabase/migrations/20261223070000_purchase_expense_payment_permissions.sql", import.meta.url),
 "utf8",
);
const invitation = readFileSync(
 new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url),
 "utf8",
);
const ui = readFileSync(
 new URL("../src/UserManagement.jsx", import.meta.url),
 "utf8",
);

test("purchase creation requires purchases.create", () => {
 assert.match(migration,/has_branch_module_access\(p_business_id, v_branch_id, ''purchases'', ''create'', ''create''\)/);
 assert.match(migration,/Purchase create permission required/);
});

test("initial purchase payments also require supplier_payments.create", () => {
 assert.match(migration,/v_paid > 0 and not public\.has_branch_module_access/);
 assert.match(migration,/''supplier_payments'', ''create'', ''create''/);
});

test("expense, supplier payment and customer payment RPCs each have separate create grants", () => {
 for (const [module, error] of [
  ["expenses","Expense create permission required"],
  ["supplier_payments","Supplier payment create permission required"],
  ["customer_payments","Customer payment create permission required"],
 ]) {
  assert.ok(migration.includes(module));
  assert.ok(migration.includes(error));
 }
});

test("trusted staff provisioning validates and stores only supported financial create grants", () => {
 assert.match(migration,/Financial module permissions must be objects/);
 assert.match(migration,/Invalid financial module permission/);
 assert.match(migration,/v_module_permissions:=jsonb_build_object/);
 assert.match(migration,/to service_role/);
 assert.match(invitation,/const financialModules: Record<string, string\[\]>/);
 assert.match(invitation,/actions\.map\(\(key\) => \[key, moduleInput\[key\] === true\]\)/);
});

test("staff invitation UI has separate purchase, expense and payment controls", () => {
 for (const label of ["Create Purchase","Create Expense","Record Supplier Payment","Record Customer Payment"]) {
  assert.ok(ui.includes(label),label);
 }
 assert.match(ui,/cloudPermissions\[module\]\?\.create === true/);
});
