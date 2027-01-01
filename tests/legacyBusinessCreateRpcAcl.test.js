import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612290001_revoke_unmetered_business_create_rpc.sql", import.meta.url), "utf8");
const fixture = await readFile(new URL("../supabase/tests/legacy_business_create_rpc_fixture.sql", import.meta.url), "utf8");
const integration = await readFile(new URL("../supabase/tests/legacy_business_create_rpc_acl.test.sql", import.meta.url), "utf8");

test("legacy SECURITY DEFINER business and group creation are restricted to service_role", () => {
  assert.ok(migration.includes("revoke all on function public.create_business(text) from public, anon, authenticated;"));
  assert.ok(migration.includes("grant execute on function public.create_business(text) to service_role;"));
  assert.ok(migration.includes("revoke all on function public.create_business_group(text) from public, anon, authenticated;"));
  assert.ok(migration.includes("grant execute on function public.create_business_group(text) to service_role;"));
  assert.ok(fixture.includes("create function public.create_business_group"));
  assert.ok(integration.includes("has_function_privilege('authenticated','public.create_business_group(text)','EXECUTE')"));
  assert.ok(integration.includes("has_function_privilege('authenticated','public.create_business(text)','EXECUTE')"));
  assert.ok(integration.includes("Should Never Exist"));
});
