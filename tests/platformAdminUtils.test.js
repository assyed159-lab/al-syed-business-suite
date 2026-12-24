import test from "node:test";
import assert from "node:assert/strict";
import { filterPlatformAdminShops, getPlatformAdminSummary } from "../src/platformAdminUtils.js";

const now = Date.parse("2026-12-24T12:00:00.000Z");
const shops = [
  {
    business_id: "a", shop_name: "Alpha Jewellers", owner_name: "Ali Khan",
    owner_email: "ali@example.com", mobile: "03001234567",
    registration_source: "manual", subscription_status: "active",
    invitation_pending: true, current_period_ends_at: "2026-12-28T12:00:00.000Z",
    payments: [
      { amount: "5000", payment_method: "cash", status: "approved" },
      { amount: 1000, payment_method: "jazzcash", status: "pending" },
      { amount: 700, payment_method: "cash", status: "rejected" }
    ]
  },
  {
    business_id: "b", shop_name: "Beta Cosmetics", owner_name: "Sara",
    owner_email: "sara@example.com", registration_source: "online",
    subscription_status: "trialing", current_period_ends_at: "2027-02-01T00:00:00.000Z",
    payments: [{ amount: 2500, payment_method: "bank", status: "approved" }]
  },
  {
    business_id: "c", shop_name: "Gamma Store", registration_source: "online",
    subscription_status: "suspended", current_period_ends_at: "2026-12-01T00:00:00.000Z",
    payments: [{ amount: 999, payment_method: "cash", status: "pending" }]
  },
  {
    business_id: "d", shop_name: "Delta Mart", registration_source: "manual",
    subscription_status: "expired", current_period_ends_at: "2026-12-20T00:00:00.000Z",
    payments: []
  }
];

test("platform summary counts shops and only approved collected payments", () => {
  assert.deepEqual(getPlatformAdminSummary(shops, now), {
    totalShops: 4,
    manualRegistrations: 2,
    activeShops: 2,
    suspendedShops: 1,
    expiredShops: 1,
    pendingInvitations: 1,
    pendingPayments: 2,
    approvedRevenue: 7500,
    cashReceived: 5000,
    expiringSoon: 1
  });
});

test("shop search matches name, owner, email and mobile case-insensitively", () => {
  assert.deepEqual(filterPlatformAdminShops(shops, "ALI").map(shop => shop.business_id), ["a"]);
  assert.deepEqual(filterPlatformAdminShops(shops, "030012").map(shop => shop.business_id), ["a"]);
  assert.deepEqual(filterPlatformAdminShops(shops, "sara@example.com").map(shop => shop.business_id), ["b"]);
});

test("shop filters isolate status, source, pending invitation and pending payment", () => {
  assert.deepEqual(filterPlatformAdminShops(shops, "", "active", now).map(shop => shop.business_id), ["a", "b"]);
  assert.deepEqual(filterPlatformAdminShops(shops, "", "expired", now).map(shop => shop.business_id), ["d"]);
  assert.deepEqual(filterPlatformAdminShops(shops, "", "suspended", now).map(shop => shop.business_id), ["c"]);
  assert.deepEqual(filterPlatformAdminShops(shops, "", "manual", now).map(shop => shop.business_id), ["a", "d"]);
  assert.deepEqual(filterPlatformAdminShops(shops, "", "online", now).map(shop => shop.business_id), ["b", "c"]);
  assert.deepEqual(filterPlatformAdminShops(shops, "", "pending_invitation", now).map(shop => shop.business_id), ["a"]);
  assert.deepEqual(filterPlatformAdminShops(shops, "", "pending_payment", now).map(shop => shop.business_id), ["a", "c"]);
});

test("summary and filtering handle absent, malformed and non-array data", () => {
  assert.equal(getPlatformAdminSummary(null, now).totalShops, 0);
  assert.deepEqual(filterPlatformAdminShops(null), []);
  assert.equal(getPlatformAdminSummary([{ payments: [{ amount: "bad", status: "approved" }] }], now).approvedRevenue, 0);
});


test("independently verified payment amount must be entered and valid", async () => {
  const { parseVerifiedPaymentAmount } = await import("../src/platformAdminUtils.js");
  assert.equal(parseVerifiedPaymentAmount("1250.50"), 1250.5);
  assert.equal(parseVerifiedPaymentAmount(" 500 "), 500);
  assert.equal(parseVerifiedPaymentAmount(""), null);
  assert.equal(parseVerifiedPaymentAmount("0"), null);
  assert.equal(parseVerifiedPaymentAmount("-10"), null);
  assert.equal(parseVerifiedPaymentAmount("not-a-number"), null);
  assert.equal(parseVerifiedPaymentAmount("10000000000"), null);
});
