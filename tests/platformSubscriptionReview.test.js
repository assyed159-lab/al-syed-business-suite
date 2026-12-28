import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const screen = await readFile(new URL("../src/PlatformSubscriptionReview.jsx", import.meta.url), "utf8");
const edge = await readFile(new URL("../supabase/functions/review-subscription-payment/index.ts", import.meta.url), "utf8");

test("platform payment review UI is shown only to immutable platform administrators", () => {
  assert.match(app, /user\?\.platform_admin === true/);
  assert.match(app, /Subscription Review/);
  assert.match(app, /page === "Subscription Review" && isPlatformAdmin/);
  assert.match(client, /session\.platform_admin !== true/);
  assert.match(edge, /operator\?\.app_metadata\?\.platform_admin !== true/);
});

test("platform review list and decisions use a server-side privileged Edge Function", () => {
  assert.match(client, /functions\/v1\/review-subscription-payment/);
  assert.match(client, /action: "list_pending"/);
  assert.match(client, /reviewPlatformSubscriptionPayment/);
  assert.match(edge, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(edge, /review_business_subscription_payment/);
  assert.match(edge, /business_subscription_payments/);
  assert.match(screen, /getPlatformPendingSubscriptionPayments/);
  assert.match(screen, /Approve & Activate/);
  assert.match(screen, /Reject/);
  assert.match(screen, /independently verify/);
  assert.match(screen, /window\.confirm/);
});

test("approval requires the verified amount, subscription period, and device limit", () => {
  assert.match(screen, /name="verified_amount"/);
  assert.match(screen, /name="period_days"/);
  assert.match(screen, /name="max_devices"/);
  assert.match(edge, /verified_amount/);
  assert.match(edge, /period_days/);
  assert.match(edge, /max_devices/);
});


test("cash customer manual registration is platform-admin only and owner sets their own password by invitation", async () => {
  const edgeFunction = await readFile(new URL("../supabase/functions/review-subscription-payment/index.ts", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/202612270007_platform_manual_shop_registration.sql", import.meta.url), "utf8");
  const screen = await readFile(new URL("../src/PlatformManualShops.jsx", import.meta.url), "utf8");
  assert.match(app, /Manual Shop Registration/);
  assert.match(app, /page === "Manual Shop Registration" && isPlatformAdmin/);
  assert.match(client, /action: "create_manual_shop"/);
  assert.ok(client.includes(String.raw`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`), "manual shop email validation must use a whitespace-aware email pattern");
  assert.match(client, /action: "set_manual_shop_license"/);
  assert.match(edgeFunction, /operator\?\.app_metadata\?\.platform_admin !== true/);
  assert.match(edge, /auth\/v1\/invite/);
  assert.match(edgeFunction, /onboarding_type: "platform_manual_shop_owner"/);
  assert.match(edgeFunction, /provision_platform_manual_shop/);
  assert.match(edgeFunction, /set_platform_manual_shop_license/);
  assert.match(edgeFunction, /cash_received !== true/);
  assert.match(migration, /grant execute on function public\.provision_platform_manual_shop[\s\S]*to service_role/);
  assert.match(migration, /grant execute on function public\.set_platform_manual_shop_license[\s\S]*to service_role/);
  assert.match(screen, /Cash payment physically receive/);
  assert.match(screen, /password email invitation se khud set karna hoga/);
  assert.match(screen, /Activate \/ Renew/);
  assert.match(screen, /Deactivate/);
  assert.match(screen, /Date\.parse\(subscription\.current_period_ends_at\)/);
  assert.match(screen, /Number\.isFinite\(periodEnd\)/);
  assert.match(screen, /Expired \/ missing expiry/);
  assert.match(screen, /Registered:/);
});
