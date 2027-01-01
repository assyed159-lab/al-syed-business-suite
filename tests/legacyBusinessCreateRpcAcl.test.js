import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612290001_revoke_unmetered_business_create_rpc.sql", import.meta.url), "utf8");
const fixture = await readFile(new URL("../supabase/tests/legacy_business_create_rpc_fixture.sql", import.meta.url), "utf8");
const integration = await readFile(new URL("../supabase/tests/legacy_business_create_rpc_acl.test.sql", import.meta.url), "utf8");

test("legacy SECURITY DEFINER business and group creation are restricted to service_role", () => {
  assert.match(migration, /revoke all on function public\\.create_business\\(text\\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\\.create_business\\(text\\) to service_role/i);
  assert.match(migration, /revoke all on function public\\.create_business_group\\(text\\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\\.create_business_group\\(text\\) to service_role/i);
  assert.match(fixture, /create function public\\.create_business_group/i);
  assert.match(integration, /has_function_privilege\\('authenticated','public\\.create_business_group\\(text\\)','EXECUTE'\\)/i);
  assert.match(integration, /has_function_privilege\\('authenticated','public\\.create_business\\(text\\)','EXECUTE'\\)/i);
  assert.match(integration, /Should Never Exist/);
});
