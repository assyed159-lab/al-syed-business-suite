import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isBusinessSubscriptionExpired } from "../src/subscriptionAccessUtils.js";
import { createSecureRequestId } from "../src/requestId.js";
const migration = await readFile(new URL("../supabase/migrations/202612270006_additional_paid_shop_licensing.sql", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const screen = await readFile(new URL("../src/AddShop.jsx", import.meta.url), "utf8");
const payments = await readFile(new URL("../src/SubscriptionPayments.jsx", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/subscription-review-postgres-check.yml", import.meta.url), "utf8");
const postgres = await readFile(new URL("../supabase/tests/subscription_review_postgres.test.sql", import.meta.url), "utf8");

test("additional shops are group-owner only and require a paid pending license without a second trial", () => {
  assert.match(migration, /gm.role = 'owner'/);
  assert.match(migration, /status in \('trialing','pending','active','expired','suspended','cancelled'\)/);
  assert.match(migration, /trial_started_at drop not null/);
  assert.match(migration, /trial_ends_at drop not null/);
  assert.match(migration, /values \(v_business_id, p_plan_code, 'pending', null, null, 1\)/);
  assert.match(migration, /business_creation_requests/);
  assert.match(migration, /select v_business_id, gm.user_id/);
  assert.match(migration, /on conflict \(request_id\) do nothing/);
  assert.match(migration, /businesses b[\s\S]*lower\(trim\(b\.name\)\)/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(client, /create_additional_business/);
  assert.match(client, /session\.group_role/);
  assert.match(app, /const isGroupAdmin = user\?\.group_role === "owner"/);
  assert.match(app, /page === "Add Shop" && isGroupAdmin/);
  assert.match(app, /handleAdditionalBusinessCreated/);
});

test("new shop UI warns about no trial and routes owners to payment until verified", () => {
  assert.match(screen, /14-day free trial nahi milega/);
  assert.match(screen, /Create Pending Paid Shop/);
  assert.match(screen, /createAdditionalBusiness/);
  assert.match(payments, /status === "pending"/);
  assert.match(payments, /free trial nahi hai/);
  assert.match(workflow, /202612270006_additional_paid_shop_licensing\.sql/);
});

test("additional shop creation is retry-safe and approval activates its own subscription", () => {
  assert.match(migration, /request_id uuid primary key/);
  assert.match(migration, /v_request\.business_id is not null/);
  assert.match(migration, /business_name/);
  assert.match(migration, /'reused', true/);
  assert.match(migration, /create or replace function public\.create_additional_business/);
  assert.match(migration, /grant execute on function public\.create_additional_business/);
  assert.match(migration, /revoke all on function public\.create_business\(text\)/);
  assert.doesNotMatch(client, /\/rpc\/create_business/);
  assert.match(postgres, /has_table_privilege\('authenticated','public\.businesses','insert'\)/);
  assert.match(postgres, /has_table_privilege\('authenticated','public\.business_members','insert'\)/);
  assert.match(postgres, /has_table_privilege\('authenticated','public\.business_groups','insert'\)/);
  assert.match(client, /p_request_id: requestId/);
  assert.match(screen, /requestId/);
});

test("pending additional shops are treated as expired/inactive by workspace access checks", () => {
  assert.equal(isBusinessSubscriptionExpired({ status: "pending" }), true);
  assert.equal(isBusinessSubscriptionExpired({ status: "active", current_period_ends_at: new Date(Date.now() + 86400000).toISOString() }), false);
});


test("additional shop idempotency keys always use cryptographically secure randomness", () => {
  assert.throws(
    () => createSecureRequestId({}),
    /secure request ID/i
  );

  let calls = 0;
  const id = createSecureRequestId({
    getRandomValues(bytes) {
      calls += 1;
      bytes.fill(0);
      return bytes;
    }
  });
  assert.equal(calls, 1);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(id, /^00000000-0000-4000-8000-000000000000$/);
  assert.doesNotMatch(screen, /Math\.random/);
});
