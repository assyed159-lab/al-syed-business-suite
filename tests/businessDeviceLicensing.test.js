import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { signInWithEmail } from "../src/supabase.js";

const migration = await readFile(new URL("../supabase/migrations/202612210046_business_device_licensing.sql", import.meta.url), "utf8");
const entitlementMigration = await readFile(new URL("../supabase/migrations/202612210049_enforce_active_business_entitlements.sql", import.meta.url), "utf8");
const deviceSessionMigration = await readFile(new URL("../supabase/migrations/20261221150000_server_device_session_enforcement.sql", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const screen = await readFile(new URL("../src/DeviceLicensing.jsx", import.meta.url), "utf8");
const inviteFunction = await readFile(new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url), "utf8");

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
  assert.ok(app.includes("<DeviceLicensing onActivated={setUser} />"));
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
  assert.match(app, /activationPages = \["Subscription & Payments", "Device Licensing", "Backup & Restore"\]/);
  assert.match(app, /Aap payment request submit kar sakte hain aur Backup & Restore se apna business data export kar sakte hain/);
  assert.match(app, /<DeviceLicensing onActivated=\{setUser\} \/>/);
  assert.match(screen, /Retry Activation/);
});


test("expired trial keeps the owner signed in with restricted recovery access", async () => {
  const previousStorage = globalThis.localStorage;
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const values = new Map();
  globalThis.localStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
    key(index) { return [...values.keys()][index] ?? null; },
    get length() { return values.size; }
  };
  globalThis.window = { crypto: { randomUUID: () => "11111111-1111-4111-8111-111111111111" } };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "Windows test browser" }
  });
  globalThis.fetch = async (url) => {
    const path = String(url);
    if (path.includes("/auth/v1/token?grant_type=password")) {
      return new Response(JSON.stringify({
        access_token: "owner-access-token",
        refresh_token: "owner-refresh-token",
        expires_in: 3600,
        user: { id: "owner-user-id", email: "owner@example.test" }
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (path.includes("/rest/v1/business_members?")) {
      return new Response(JSON.stringify([{ business_id: "business-id", role: "admin" }]), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
    if (path.includes("/rest/v1/business_group_members?")) {
      return new Response(JSON.stringify([{ group_id: "group-id", role: "owner" }]), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
    if (path.includes("/rest/v1/businesses?")) {
      return new Response(JSON.stringify([{ id: "business-id", name: "Test Shop", group_id: "group-id" }]), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
    if (path.includes("/rest/v1/rpc/activate_business_device")) {
      return new Response(JSON.stringify({ message: "Free trial expired. A paid subscription is required." }), {
        status: 400, headers: { "Content-Type": "application/json" }
      });
    }
    throw new Error("Unexpected test request: " + path);
  };

  try {
    const session = await signInWithEmail("owner@example.test", "test-password");
    assert.equal(session.device_activation_status, "blocked");
    assert.match(session.device_activation_error, /trial expired/i);
    const saved = JSON.parse(localStorage.getItem("alsyed_suite_supabase_session"));
    assert.equal(saved.user.id, "owner-user-id");
    assert.equal(saved.device_activation_status, "blocked");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
    else delete globalThis.navigator;
  }
});


test("database enforces subscription expiry on all business-owned writes", () => {
  assert.match(entitlementMigration, /before insert or update or delete on public\.%I/);
  assert.match(entitlementMigration, /Business subscription is not active/);
  for (const table of ["sales", "products", "expenses", "customers", "business_settings", "branch_memberships", "businesses"]) {
    assert.match(entitlementMigration, new RegExp("'" + table + "'"));
  }
  assert.match(entitlementMigration, /if not found then[\s\S]*Existing pre-subscription businesses remain grandfathered/);
  assert.doesNotMatch(entitlementMigration, /'business_subscription_payments'/);
  assert.doesNotMatch(entitlementMigration, /'business_device_activations'/);
});

test("open app sessions periodically recheck subscription and device activation and route restricted owners to recovery", () => {
  assert.match(app, /window\.setInterval\(refreshEntitlements, 60_000\)/);
  assert.match(app, /window\.addEventListener\("focus", refreshEntitlements\)/);
  assert.match(app, /document\.addEventListener\("visibilitychange", handleVisibilityChange\)/);
  assert.match(app, /refreshBusinessDeviceActivation/);
  assert.match(client, /export async function refreshBusinessDeviceActivation/);
  assert.match(client, /if \(!isActive\)/);
  assert.match(client, /device_activation_status: "blocked"/);
  assert.match(client, /issueBusinessDeviceSession\(session\)/);
  assert.match(client, /session\.device_activation_status === "legacy"/);
  assert.match(app, /isBusinessSubscriptionExpired\(businessSubscription\)/);
  assert.match(app, /const accessRestricted = activationBlocked \|\| subscriptionExpired/);
  assert.match(app, /accessRestricted && isAdmin/);
  assert.match(app, /accessRestricted && !isAdmin/);
});


test("server-issued device sessions are required for authenticated business writes and revoked on deactivation", () => {
  assert.match(deviceSessionMigration, /create table if not exists public\.business_device_sessions/);
  assert.match(deviceSessionMigration, /create or replace function public\.create_business_device_session/);
  assert.match(deviceSessionMigration, /create or replace function public\.validate_business_device_session/);
  assert.match(deviceSessionMigration, /create or replace function public\.revoke_business_device_session/);
  assert.match(deviceSessionMigration, /assign_branch_staff_membership_with_device_session/);
  assert.match(deviceSessionMigration, /token_hash text not null unique/);
  assert.match(deviceSessionMigration, /expires_at > now\(\)/);
  assert.match(deviceSessionMigration, /set revoked_at = coalesce\(revoked_at, now\(\)\)/);
  assert.match(deviceSessionMigration, /current_setting\('request\.headers', true\)/);
  assert.match(deviceSessionMigration, /v_headers ->> 'x-client-info'/);
  assert.match(deviceSessionMigration, /before insert or update or delete on public\.%I/);
  assert.match(deviceSessionMigration, /'stock_transfers'/);
  assert.match(deviceSessionMigration, /ds\.user_id = auth\.uid\(\)/);
  assert.match(deviceSessionMigration, /da\.is_active = true/);
  assert.match(client, /headers\.set\([\s\S]*?"x-client-info"/);
  assert.match(client, /AlSyedBusinessSuite;device-session=/);
  assert.match(client, /path\.startsWith\("\/functions\/v1\/"\)/);
  assert.match(client, /rpc\/create_business_device_session/);
  assert.match(client, /rpc\/validate_business_device_session/);
  assert.match(client, /rpc\/revoke_business_device_session/);
  assert.match(client, /tokenValid === true/);
  assert.match(client, /device_session_expires_at/);
  assert.match(inviteFunction, /validate_business_device_session/);
  assert.match(inviteFunction, /assign_branch_staff_membership_with_device_session/);
  assert.match(inviteFunction, /"x-client-info": req\.headers\.get\("x-client-info"\)/);
});
