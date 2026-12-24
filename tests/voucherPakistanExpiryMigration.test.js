import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/202612240001_voucher_pakistan_expiry.sql", import.meta.url), "utf8");

test("voucher expiry migration patches exactly one server-side guard to Pakistan business date", () => {
  assert.match(migration, /public\\.commit_pos_sale\\(uuid,uuid,jsonb\\)::regprocedure/);
  assert.match(migration, /v_voucher\\.expires_on < current_date/);
  assert.match(migration, /now\\(\\) at time zone ''Asia\\/Karachi''/);
  assert.match(migration, /if v_count <> 1 then/);
  assert.match(migration, /execute pg_catalog\\.replace\\(v_definition, v_old, v_new\\)/);
});
