import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const component = await readFile(new URL("../src/CashRegister.jsx", import.meta.url), "utf8");
const migration = await readFile(new URL("../supabase/migrations/20261221165000_cash_closing_staff_permission_guard.sql", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/transaction-postgres-check.yml", import.meta.url), "utf8");
const postgresTest = await readFile(new URL("../supabase/tests/cash_register_postgres.test.sql", import.meta.url), "utf8");

test("Cash Register UI honors explicitly granted close-day permission", () => {
  assert.match(component, /const canCloseDay = isAdmin \|\| hasModulePermission\(permissions, "cash_register", "close_day"\)/);
  assert.match(component, /async function submitDailyClosing\(event\) \{[\s\S]*?if \(!canCloseDay\) return;/);
  assert.match(component, /\{canCloseDay && \([\s\S]*?Daily Closing & Variance/);
});

test("final daily-closing migration enforces delegated branch permission, not admin-only access", () => {
  assert.match(migration, /cash_register\.close_day/);
  assert.match(migration, /Cash register close permission required/);
  assert.match(migration, /Only a business admin can close the register/);
  assert.match(workflow, /20261221160000_cash_closing_idempotency_replay\.sql[\s\S]*?20261221165000_cash_closing_staff_permission_guard\.sql/);
  assert.match(postgresTest, /Staff with cash_register\.close_day could not close the register/);
  assert.match(postgresTest, /Staff without cash_register\.close_day closed the register/);
});
