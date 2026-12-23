import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../supabase/functions/business-agent/index.ts", import.meta.url), "utf8");

test("business agent requires a signed-in Supabase user and checks business membership", () => {
  assert.match(source, /\/auth\/v1\/user/);
  assert.match(source, /business_members/);
  assert.match(source, /business_access_required/);
});

test("branch staff must have an active assignment to an active branch", () => {
  assert.match(source, /is_active/);
  assert.match(source, /branch_memberships/);
  assert.match(source, /active_branch_assignment_required/);
});

test("AI provider credentials stay server-side and no service-role client is used", () => {
  assert.match(source, /Deno\.env\.get\("OPENAI_API_KEY"\)/);
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(source, /supabaseAdmin/);
});

test("only the configured application origin is allowed", () => {
  assert.match(source, /APP_ALLOWED_ORIGINS/);
  assert.match(source, /origin_not_allowed/);
});

test("assistant is read-only and does not accept arbitrary database actions", () => {
  assert.match(source, /You are read-only/);
  assert.doesNotMatch(source, /\.from\([^)]*\)\.(insert|update|delete|upsert)\(/);
});
