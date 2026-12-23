import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(
  new URL("../supabase/migrations/20261222170000_enforce_active_branch_module_permissions.sql", import.meta.url),
  "utf8"
);

test("module permission helper requires an active matching branch for staff", () => {
  assert.match(sql, /from public\\.branches b\\s+join public\\.branch_memberships bm/i);
  assert.match(sql, /b\\.id = p_branch_id[\\s\\S]*b\\.business_id = p_business_id[\\s\\S]*b\\.is_active = true/i);
  assert.match(sql, /bm\\.user_id = \\(select auth\\.uid\\(\\)\\)/i);
  assert.match(sql, /bm\\.is_active = true/i);
});

test("business administrators retain the existing module access bypass", () => {
  assert.match(sql, /select public\\.is_business_admin\\(p_business_id\\)\\s+or exists/i);
});

test("nested permissions remain authoritative with legacy fallback", () => {
  assert.match(sql, /jsonb_typeof\\(bm\\.permissions -> p_module\\) = 'object'/i);
  assert.match(sql, /bm\\.permissions #>> array\\[p_module, p_action\\]/i);
  assert.match(sql, /bm\\.permissions ->> coalesce\\(p_legacy_action, p_action\\)/i);
});

test("helper execute privileges remain limited to authenticated users", () => {
  assert.match(sql, /revoke all on function public\\.has_branch_module_access\\(uuid,uuid,text,text,text\\)[\\s\\S]*from public, anon/i);
  assert.match(sql, /grant execute on function public\\.has_branch_module_access\\(uuid,uuid,text,text,text\\)[\\s\\S]*to authenticated/i);
});
