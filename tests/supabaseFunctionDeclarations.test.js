import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/supabase.js", import.meta.url), "utf8");

test("Supabase client has no duplicate top-level function declarations", () => {
  const names = [...source.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map(match => match[1]);
  const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
  assert.deepEqual([...new Set(duplicates)], []);
});

test("owner and Platform Admin client operations remain exported", () => {
  for (const name of ["signUpBusinessOwner", "getCurrentUserId", "getBusinessDeviceLicenses", "revokeBusinessDeviceLicense", "getPlatformBusinesses", "setPlatformBusinessStatus", "approvePlatformSubscriptionPayment", "inviteBusinessOwner", "provisionExistingBusinessOwner"]) {
    assert.match(source, new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\s*\\(`));
  }
});
