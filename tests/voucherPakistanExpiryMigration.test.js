import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/202612240001_voucher_pakistan_expiry.sql", import.meta.url), "utf8");

test("voucher expiry migration patches exactly one server-side guard to Pakistan business date", () => {
  assert.ok(migration.includes("'public.commit_pos_sale(uuid,uuid,jsonb)'::regprocedure"));
  assert.ok(migration.includes("v_old text := 'v_voucher.expires_on < current_date';"));
  assert.ok(migration.includes("v_new text := 'v_voucher.expires_on < (now() at time zone ''Asia/Karachi'')::date';"));
  assert.ok(migration.includes("if v_count <> 1 then"));
  assert.ok(migration.includes("execute pg_catalog.replace(v_definition, v_old, v_new);"));
});
