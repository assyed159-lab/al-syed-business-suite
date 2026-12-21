import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612210045_owner_self_registration.sql", import.meta.url), "utf8");
const login = await readFile(new URL("../src/Login.jsx", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("owner signup provisions workspace records in the Auth transaction", () => {
  for (const expected of [
    "after insert on auth.users",
    "business_groups(name)",
    "businesses(name, group_id)",
    "business_group_members(group_id, user_id, role)",
    "business_members(business_id, user_id, role)",
    "public.branches(business_id, name, code, is_default, is_active)",
    "public.business_settings(",
    "public.business_subscriptions",
    "now() + interval '14 days'",
    "max_devices",
    "Business members can view subscription",
    "'PKR'",
    "'DD/MM/YYYY'",
    "security definer",
    "set search_path = ''"
  ]) assert.ok(migration.includes(expected), "Missing onboarding safeguard: " + expected);
  assert.match(migration, /revoke all on function public\.provision_new_business_owner\(\) from public, anon, authenticated/i);
});

test("registration is explicit and preserves existing email login", () => {
  assert.match(login, /signInWithEmail/);
  assert.match(login, /signUpBusinessOwner/);
  assert.match(client, /onboarding_type:\s*"business_owner"/);
  assert.match(client, /auth\/v1\/signup/);
});

test("new business receives a single 14-day trial and the app displays its dates", () => {
  assert.match(migration, /insert into public\.business_subscriptions\([\s\S]*?'trial'[\s\S]*?'trialing'[\s\S]*?now\(\) \+ interval '14 days'[\s\S]*?1[\s\S]*?\);/i);
  assert.match(client, /export async function getBusinessSubscription/);
  assert.match(client, /business_subscriptions\?select=plan_code,status,trial_started_at,trial_ends_at,current_period_starts_at,current_period_ends_at,max_devices/);
  assert.match(app, /Al Syed 14-Day Free Trial/);
  assert.match(app, /businessSubscription\.trial_ends_at/);
});
