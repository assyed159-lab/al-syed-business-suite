import test from "node:test";
import assert from "node:assert/strict";
import { isBusinessSubscriptionExpired } from "../src/subscriptionAccessUtils.js";

const now = Date.parse("2026-12-21T12:00:00.000Z");

test("legacy businesses without a subscription row remain available", () => {
  assert.equal(isBusinessSubscriptionExpired(null, now), false);
});

test("active trials remain available until their exact expiry time", () => {
  assert.equal(isBusinessSubscriptionExpired({
    status: "trialing",
    trial_ends_at: "2026-12-21T12:00:01.000Z"
  }, now), false);
  assert.equal(isBusinessSubscriptionExpired({
    status: "trialing",
    trial_ends_at: "2026-12-21T12:00:00.000Z"
  }, now), true);
});

test("paid subscriptions remain available until their paid period ends", () => {
  assert.equal(isBusinessSubscriptionExpired({
    status: "active",
    current_period_ends_at: "2026-12-22T12:00:00.000Z"
  }, now), false);
  assert.equal(isBusinessSubscriptionExpired({
    status: "active",
    current_period_ends_at: "2026-12-20T12:00:00.000Z"
  }, now), true);
});

test("missing expiry dates and inactive statuses fail closed", () => {
  assert.equal(isBusinessSubscriptionExpired({ status: "trialing" }, now), true);
  assert.equal(isBusinessSubscriptionExpired({ status: "active" }, now), true);
  for (const status of ["expired", "suspended", "cancelled", "pending", "unknown"]) {
    assert.equal(isBusinessSubscriptionExpired({ status }, now), true, status);
  }
});
