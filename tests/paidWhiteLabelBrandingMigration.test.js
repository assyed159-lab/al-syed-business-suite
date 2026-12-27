import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/202612240002_paid_white_label_branding.sql", import.meta.url), "utf8");

test("white-label migration has complete UUID-scoped Storage policies and no malformed SQL fragments", () => {
  assert.match(migration, /\^\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{12\}\$/i);
  assert.match(migration, /storage\.foldername\(name\)\)\[2\] = 'logo'/);
  assert.match(migration, /array_length\(storage\.foldername\(name\), 1\) = 2/);
  assert.doesNotMatch(migration, /\^\[0-9a-f-\]\{36\}/);
  assert.equal((migration.match(/comment on table public\.business_subscription_entitlements is/gi) || []).length, 1);
});

test("paid entitlement writes are unavailable to browser roles", () => {
  assert.match(migration, /revoke insert, update, delete on public\.business_subscription_entitlements\s+from anon, authenticated/i);
  assert.match(migration, /grant select on public\.business_subscription_entitlements to authenticated/i);
  assert.match(migration, /grant all on public\.business_subscription_entitlements to service_role/i);
});

test("expired business admins may clear an old logo but cannot set a new logo", () => {
  assert.match(migration, /logo_path is not null\s+or exists\s*\(/);
  assert.match(migration, /logo_path is null\s+or exists\s*\(/);
  assert.match(migration, /create policy "Business admins can read their business logos for cleanup"/);
  assert.match(migration, /public\.is_business_admin\(\(\(storage\.foldername\(name\)\)\[1\]\)::uuid\)/);
  assert.match(migration, /create policy "Business admins can clean up their business logos"/);
  assert.doesNotMatch(migration, /create policy "Paid business admins can delete business branding"/);
});


test("logo uploads cannot bypass the trusted image sanitizer through Storage REST", () => {
  assert.doesNotMatch(migration, /create policy "Paid business admins can upload business logos"/);
  assert.match(migration, /All uploads must pass through business-branding-logo/);
});
