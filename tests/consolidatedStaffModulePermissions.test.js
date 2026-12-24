import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/20261223110000_consolidated_staff_module_permissions.sql", import.meta.url), "utf8");
const postgres = readFileSync(new URL("../supabase/tests/inventory_permissions_postgres.test.sql", import.meta.url), "utf8");
const fixture = readFileSync(new URL("../supabase/tests/inventory_permissions_postgres_fixture.sql", import.meta.url), "utf8");

test("financial write RPCs have independent server-side module guards", () => {
  for (const module of ["purchases", "expenses", "supplier_payments", "customer_payments"]) {
    assert.ok(migration.includes(module), `Missing ${module} guard`);
  }
  assert.match(migration, /Purchase create permission required/);
  assert.match(migration, /Expense create permission required/);
  assert.match(migration, /Supplier payment create permission required/);
  assert.match(migration, /Customer payment create permission required/);
  assert.match(migration, /v_paid > 0 and not public\\.has_branch_module_access/);
});

test("Cash Register requests, approvals and rejections use separate branch grants", () => {
  assert.match(migration, /request_cash_in/);
  assert.match(migration, /request_cash_out/);
  assert.match(migration, /case when p_status=''approved'' then ''approve'' else ''reject'' end/);
  assert.match(migration, /Cash Register review permission required/);
  assert.match(migration, /c\\.branch_id/);
});

test("one provisioning rewrite validates and stores all module permission objects", () => {
  for (const module of ["purchases", "expenses", "supplier_payments", "customer_payments", "cash_register", "reports"]) {
    assert.ok(migration.includes(module), `Missing ${module} in combined provisioning RPC`);
  }
  assert.match(migration, /Invalid Sales permission/);
  assert.match(migration, /Invalid financial module permission/);
  assert.match(migration, /Invalid Cash Register permission/);
  assert.match(migration, /Invalid Reports permission/);
  assert.match(migration, /to service_role/);
  assert.match(migration, /get_current_branch_permissions/);
});

test("PostgreSQL fixture and integration suite cover all three permission groups", () => {
  for (const fn of ["commit_purchase", "commit_expense", "commit_supplier_payment", "commit_customer_payment", "create_cash_register_request", "review_cash_register_request"]) {
    assert.ok(fixture.includes(`create function public.${fn}`), `Missing fixture ${fn}`);
  }
  for (const marker of ["Financial module", "Cash Register", "Reports view/export"]) {
    assert.ok(postgres.includes(marker), `Missing PostgreSQL coverage for ${marker}`);
  }
});
