import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../supabase/migrations/20261223060000_sales_create_discount_permissions.sql", import.meta.url),
  "utf8",
);
const invitation = readFileSync(
  new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url),
  "utf8",
);
const lifecycleMigration = readFileSync(
  new URL("../supabase/migrations/20261223080000_sales_return_refund_exchange_permissions.sql", import.meta.url),
  "utf8",
);
const ui = readFileSync(
  new URL("../src/UserManagement.jsx", import.meta.url),
  "utf8",
);

test("POS checkout requires the explicit Sales create action", () => {
  assert.match(migration, /has_branch_module_access\(p_business_id, v_branch_id, ''sales'', ''create'', ''create''\)/);
  assert.match(migration, /Sales create permission required/);
  assert.match(migration, /Expected exactly one POS branch-create guard to patch/);
});

test("any manual or voucher discount requires Sales discount permission", () => {
  assert.match(migration, /v_discount > 0 and not public\.has_branch_module_access/);
  assert.match(migration, /''sales'', ''discount'', ''create''/);
  assert.match(migration, /Sales discount permission required/);
});

test("staff provisioning accepts only literal-boolean Sales create and discount grants", () => {
  assert.ok(migration.includes("e.key not in (''create'',''discount'') or jsonb_typeof(e.value)<>''boolean''"));
  assert.match(migration, /v_sales:=jsonb_build_object/);
  assert.match(invitation, /const salesActions = \["create", "discount", "create_return", "confirm_refund_payout", "create_exchange"\]/);
  assert.match(invitation, /salesActions\.map\(\(key\) => \[key, salesInput\[key\] === true\]\)/);
});

test("staff invitation UI exposes separate Sales create and discount controls", () => {
  assert.match(ui, /POS Sales permissions/);
  assert.match(ui, /cloudPermissions\.sales\?\.\[permission\] === true/);
  assert.match(ui, /"Create Sale"/);
  assert.match(ui, /"Apply Discount"/);
});

test("returns, refund payout and exchanges each require separate database grants", () => {
  assert.match(lifecycleMigration, /''sales'',''create_return'',''create''/);
  assert.match(lifecycleMigration, /''sales'',''confirm_refund_payout'',''create''/);
  assert.match(lifecycleMigration, /''sales'',''create_exchange'',''create''/);
  assert.match(lifecycleMigration, /Sales return permission required/);
  assert.match(lifecycleMigration, /Sales refund payout permission required/);
  assert.match(lifecycleMigration, /Sales exchange permission required/);
  assert.match(lifecycleMigration, /Expected one Sales permission allow-list/);
  assert.match(lifecycleMigration, /Expected one Sales permission persistence field/);
});

test("staff invitation UI exposes independent return, refund and exchange controls", () => {
  assert.match(ui, /"Create Return"/);
  assert.match(ui, /"Confirm Refund Payout"/);
  assert.match(ui, /"Create Exchange"/);
});
