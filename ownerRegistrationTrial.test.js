import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const migration = await readFile(new URL("../supabase/migrations/202612270001_owner_self_registration_trial.sql", import.meta.url), "utf8");
const login = await readFile(new URL("../src/Login.jsx", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
test("owner registration provisions one first business and one 14-day trial atomically", () => {
  for (const value of ["after insert or update of email_confirmed_at on auth.users", "new.email_confirmed_at is null", "public.business_groups(name)", "public.businesses(name, group_id)", "public.business_group_members(group_id, user_id, role)", "public.business_members(business_id, user_id, role)", "public.branches(business_id, name, code, is_default, is_active)", "public.business_settings(", "public.business_subscriptions(", "now() + interval '14 days'", "security definer", "set search_path = ''", "revoke all on function public.provision_new_business_owner() from public, anon, authenticated"]) assert.ok(migration.includes(value), "Missing: " + value);
});
test("signup is explicit, validates inputs, and preserves existing email login/support", () => {
  assert.match(login, /signInWithEmail/); assert.match(login, /signUpBusinessOwner/); assert.match(login, /ContactUs/); assert.match(login, /confirmPassword/);
  assert.match(client, /onboarding_type: "business_owner"/); assert.match(client, /Confirmation ke baad first business aur 14-day trial automatically create hoga/); assert.match(client, /auth\/v1\/signup/); assert.match(client, /business_subscriptions\?select=plan_code,status,trial_started_at,trial_ends_at,current_period_starts_at,current_period_ends_at,max_devices/);
});
test("trial end date is visible in authenticated workspace", () => {
  assert.match(app, /Al Syed 14-Day Free Trial/); assert.match(app, /businessSubscription\.trial_ends_at/);
});

test("owner signup email validation uses a correctly escaped email pattern", () => {
  assert.ok(client.includes(String.raw`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`));
  assert.ok(!client.includes(String.raw`/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/`));
});
