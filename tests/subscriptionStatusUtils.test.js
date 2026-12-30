import test from "node:test";
import assert from "node:assert/strict";
import { describeSubscriptionStatus } from "../src/subscriptionStatusUtils.js";

const now = Date.parse("2026-12-30T12:00:00.000Z");

test("shows an active 14-day trial", () => {
  const result = describeSubscriptionStatus({ status: "trialing", trial_ends_at: "2027-01-13T12:00:00.000Z" }, now);
  assert.equal(result.kind, "trial");
  assert.equal(result.expiresAt, "2027-01-13T12:00:00.000Z");
});

test("warns when a trial has seven days or less remaining", () => {
  const result = describeSubscriptionStatus({ status: "trialing", trial_ends_at: "2027-01-05T12:00:00.000Z" }, now);
  assert.equal(result.kind, "expiring");
});

test("treats an elapsed trial as expired even before status is updated", () => {
  const result = describeSubscriptionStatus({ status: "trialing", trial_ends_at: "2026-12-30T11:59:59.000Z" }, now);
  assert.equal(result.kind, "expired");
});

test("shows an active paid subscription and warns near expiry", () => {
  assert.equal(describeSubscriptionStatus({ status: "active", current_period_ends_at: "2027-03-01T00:00:00.000Z" }, now).kind, "active");
  assert.equal(describeSubscriptionStatus({ status: "active", current_period_ends_at: "2027-01-03T00:00:00.000Z" }, now).kind, "expiring");
});

test("does not mark an elapsed paid period active", () => {
  assert.equal(describeSubscriptionStatus({ status: "active", current_period_ends_at: "2026-12-29T00:00:00.000Z" }, now).kind, "expired");
});

test("preserves pre-subscription legacy access without inventing an expiry", () => {
  const result = describeSubscriptionStatus({ status: "active", legacy_grandfathered: true }, now);
  assert.equal(result.kind, "active");
  assert.equal(result.expiresAt, undefined);
});

test("missing and suspended subscriptions require attention", () => {
  assert.equal(describeSubscriptionStatus(null, now).kind, "missing");
  assert.equal(describeSubscriptionStatus({ status: "suspended" }, now).kind, "expired");
});
