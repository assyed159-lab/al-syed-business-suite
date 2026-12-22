import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261221135000_cash_request_staff_permission_guard.sql", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/transaction-postgres-check.yml", import.meta.url), "utf8");
const fixture = await readFile(new URL("../supabase/tests/cash_register_postgres_fixture.sql", import.meta.url), "utf8");
const postgresTest = await readFile(new URL("../supabase/tests/cash_register_postgres.test.sql", import.meta.url), "utf8");

test("final cash request migration restores action-specific staff permissions", () => {
  assert.match(migration, /cash_register\.request_cash_in/);
  assert.match(migration, /cash_register\.request_cash_out/);
  assert.match(migration, /case when p_transaction_type='cash_in'/);
  assert.match(migration, /Could not restore cash-in\/cash-out module permission checks/);
  assert.match(workflow, /20261221130000_cash_request_idempotency_and_review_replay\.sql[\s\S]*?20261221135000_cash_request_staff_permission_guard\.sql/);
  assert.match(fixture, /WHEN 'cash_register\.request_cash_in' THEN p\.can_cash_in/);
  assert.match(fixture, /WHEN 'cash_register\.request_cash_out' THEN p\.can_cash_out/);
  assert.match(postgresTest, /Staff with cash_register\.request_cash_in could not submit cash in/);
  assert.match(postgresTest, /Staff without cash_register\.request_cash_out submitted cash out/);
});
