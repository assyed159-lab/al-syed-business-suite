import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612210046_business_device_licensing.sql", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const screen = await readFile(new URL("../src/DeviceLicensing.jsx", import.meta.url), "utf8");

test("device activation is business-admin-only and enforces the subscription device limit", () => {
  assert.match(migration, /public\.is_business_admin\(p_business_id\)/);
  assert.match(migration, /for update/);
  assert.match(migration, /v_active_count >= v_subscription\.max_devices/);
  assert.match(migration, /v_subscription\.trial_ends_at <= now\(\)/);
  assert.match(migration, /revoke all on function public\.activate_business_device\(uuid,uuid,text\) from public, anon/);
  assert.match(migration, /grant execute on function public\.activate_business_device\(uuid,uuid,text\) to authenticated/);
  assert.match(migration, /revoke insert, update, delete on public\.business_device_activations from authenticated/);
  assert.match(migration, /using \(public\.is_business_member\(business_id\)\)/);
  assert.match(migration, /v_subscription\.status not in \(\x27trialing\x27,\x27active\x27\)/);
});

test("browser installation gets a random per-business ID and activation is checked at login", () => {
  assert.match(client, /getOrCreateBusinessDeviceId/);
  assert.match(client, /window\.crypto\?\.randomUUID/);
  assert.match(client, /rpc\/activate_business_device/);
  assert.match(client, /await activateBusinessDevice\(\)/);
  assert.match(client, /rpc\/deactivate_business_device/);
  assert.match(client, /export function getCurrentBusinessDeviceId/);
});

test("admins can view and deactivate registered business devices", () => {
  assert.match(app, /Device Licensing/);
  assert.match(app, /<DeviceLicensing \/>/);
  assert.match(screen, /getBusinessDevices/);
  assert.match(screen, /deactivateBusinessDevice/);
  assert.match(screen, /subscription\.max_devices/);
  assert.match(screen, /device\.device_id !== currentDeviceId/);
});

test("staff can reuse the already licensed device but cannot register a new one", () => {
  const memberCheck = migration.indexOf("public.is_business_member(p_business_id)");
  const activeDeviceCheck = migration.indexOf("if found and v_activation.is_active then");
  const adminCheck = migration.indexOf("Only a business owner/admin can activate a new device");
  assert.ok(memberCheck >= 0 && activeDeviceCheck > memberCheck && adminCheck > activeDeviceCheck);
});


test("failed device activation preserves the authenticated session for subscription recovery", () => {
  assert.match(client, /device_activation_status: "blocked"/);
  assert.match(client, /Keep the authenticated owner session/);
  assert.match(client, /export async function retryBusinessDeviceActivation/);
  assert.match(app, /activationBlocked/);
  assert.match(app, /activationPages = \["Subscription & Payments", "Device Licensing"\]/);
  assert.match(app, /<DeviceLicensing onActivated=\{setUser\} \/>/);
  assert.match(screen, /Retry Activation/);
});
