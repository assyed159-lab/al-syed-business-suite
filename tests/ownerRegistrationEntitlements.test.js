import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const migration = await readFile(new URL("../supabase/migrations/202612270001_owner_self_registration_trial.sql", import.meta.url), "utf8");
const entitlement = await readFile(new URL("../supabase/migrations/202612270005_enforce_active_business_entitlements.sql", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
test("owner signup provisions a verified account and 14-day trial before entitlement-guarded rows", () => {
  assert.match(migration, /after insert or update of email_confirmed_at on auth\.users/);
  assert.match(migration, /new\.email_confirmed_at is null/);
  assert.match(migration, /now\(\) \+ interval '14 days'/);
  const trial = migration.indexOf("insert into public.business_subscriptions");
  const membership = migration.indexOf("insert into public.business_members");
  const branch = migration.indexOf("insert into public.branches");
  const settings = migration.indexOf("insert into public.business_settings");
  assert.ok(trial > 0 && trial < membership && trial < branch && trial < settings);
  assert.doesNotMatch(entitlement, /'businesses',\s*'business_members'/);
  assert.match(entitlement, /before update or delete on public\.businesses/);
});
test("browser session activates devices on login, restore, and business switch", () => {
  assert.match(client, /establishBusinessDeviceSession\(session\)/);
  assert.match(client, /establishBusinessDeviceSession\(restored\)/);
  assert.match(client, /switchActiveBusiness/);
  assert.match(client, /retryBusinessDeviceActivation/);
});
test("subscription expiry restricts workspace access and retains renewal/recovery pages", () => {
  assert.match(app, /isBusinessSubscriptionExpired\(businessSubscription\)/);
  assert.match(app, /Subscription & Payments/);
  assert.match(app, /Device Licensing/);
  assert.match(app, /accessRestricted/);
});
