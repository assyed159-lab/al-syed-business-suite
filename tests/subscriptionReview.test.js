import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612270004_secure_subscription_review.sql", import.meta.url), "utf8");
const edge = await readFile(new URL("../supabase/functions/review-subscription-payment/index.ts", import.meta.url), "utf8");
const deviceMigration = await readFile(new URL("../supabase/migrations/202612270002_business_device_licensing.sql", import.meta.url), "utf8");

test("only a trusted server-side platform operator can review a pending payment", () => {
  assert.match(migration, /auth\.jwt\(\)->>'role'.*service_role/);
  assert.match(migration, /raw_app_meta_data->>'platform_admin'/);
  assert.match(migration, /for update/);
  assert.match(migration, /v_payment\.status <> 'pending'/);
  assert.match(migration, /revoke all on function public\.review_business_subscription_payment[\s\S]*from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.review_business_subscription_payment\(uuid,text,uuid,text,numeric,integer,integer\)[\s\S]*to service_role/);
});

test("approved payments activate a dated plan and set the selected device allowance", () => {
  assert.match(migration, /p_verified_amount is null or round\(p_verified_amount, 2\) <> v_payment\.amount/);
  assert.match(migration, /current_period_ends_at/);
  assert.match(migration, /make_interval\(days => p_period_days\)/);
  assert.match(migration, /max_devices = p_max_devices/);
  assert.match(migration, /status = 'active'/);
  assert.match(migration, /p_period_days < 1 or p_period_days > 3660/);
  assert.match(migration, /p_max_devices < 1 or p_max_devices > 100/);
});

test("Edge Function verifies the caller with Auth and checks immutable app metadata", () => {
  assert.match(edge, /\/auth\/v1\/user/);
  assert.match(edge, /operator\?\.app_metadata\?\.platform_admin !== true/);
  assert.match(edge, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(edge, /verified_amount/);
  assert.match(edge, /review_business_subscription_payment/);
  assert.doesNotMatch(edge, /Deno\.env\.get\(["']SUPABASE_SERVICE_ROLE_KEY["']\)[\s\S]*console\.log/);
});

test("the privileged Edge Function rejects unknown browser origins and malformed JSON shapes", () => {
  assert.match(edge, /APP_ALLOWED_ORIGINS/);
  assert.match(edge, /action === "list_pending"/);
  assert.match(edge, /operator\\?\\.app_metadata\\?\\.platform_admin !== true/);
  assert.match(edge, /allowedOrigins\.includes\(origin\)/);
  assert.doesNotMatch(edge, /Access-Control-Allow-Origin": "\*"/);
  assert.match(edge, /typeof parsedBody !== "object" \|\| Array\.isArray\(parsedBody\)/);
  assert.match(edge, /Vary": "Origin"/);
  assert.match(edge, /Access-Control-Allow-Headers.*x-client-info/);
});

test("expired paid subscriptions cannot activate or renew a device slot", () => {
  assert.match(migration, /current_period_ends_at is null or v_subscription\.current_period_ends_at <= now\(\)/);
  assert.match(migration, /revoke all on function public\.activate_business_device/);
  assert.match(deviceMigration, /for update/);
});


test("paid subscription end date is displayed instead of the expired trial date", async () => {
  const payments = await readFile(new URL("../src/SubscriptionPayments.jsx", import.meta.url), "utf8");
  const devices = await readFile(new URL("../src/DeviceLicensing.jsx", import.meta.url), "utf8");
  assert.match(payments, /subscription\.status === "active" \? subscription\.current_period_ends_at : subscription\.trial_ends_at/);
  assert.match(devices, /Paid subscription ends:/);
});
