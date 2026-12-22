import test from "node:test";
import assert from "node:assert/strict";
import { evaluateVoucher, getLocalDateKey, getPakistanBusinessDateKey, isValidDateKey, isVoucherUnusedForDeletion } from "../src/voucherValidationUtils.js";

const today = "2026-12-19";

test("percentage vouchers calculate rounded discounts and allow expiry on the current business date", () => {
  const result = evaluateVoucher({ type: "percent", value: 10, minPurchase: 100, expiresOn: today, maxUses: 5, usedCount: 2, active: true }, 125.55, today);
  assert.deepEqual(result, { ok: true, discount: 12.55 });
});

test("fixed vouchers cannot discount more than the eligible cart value", () => {
  assert.deepEqual(evaluateVoucher({ type: "fixed", value: 500, minPurchase: 0 }, 120), { ok: true, discount: 120 });
});

test("voucher validation rejects unknown types, invalid percentages, and malformed amounts", () => {
  assert.equal(evaluateVoucher({ type: "cash", value: 10 }, 100).reason, "invalid_discount");
  assert.equal(evaluateVoucher({ type: "percent", value: 101 }, 100).reason, "invalid_discount");
  assert.equal(evaluateVoucher({ type: "fixed", value: NaN }, 100).reason, "invalid_discount");
  assert.equal(evaluateVoucher({ type: "fixed", value: 10, minPurchase: -1 }, 100).reason, "invalid_minimum");
});

test("voucher validation rejects expired dates, impossible dates, and invalid usage limits", () => {
  assert.equal(evaluateVoucher({ type: "fixed", value: 10, expiresOn: "2026-12-18" }, 100, today).reason, "expired");
  assert.equal(evaluateVoucher({ type: "fixed", value: 10, expiresOn: "2026-02-30" }, 100, today).reason, "invalid_expiry");
  assert.equal(evaluateVoucher({ type: "fixed", value: 10, maxUses: 0 }, 100, today).reason, "invalid_limit");
  assert.equal(evaluateVoucher({ type: "fixed", value: 10, maxUses: 1, usedCount: -1 }, 100, today).reason, "invalid_usage");
});

test("voucher validation enforces active state and minimum purchase", () => {
  assert.equal(evaluateVoucher({ type: "fixed", value: 10, active: false }, 100).reason, "inactive");
  assert.equal(evaluateVoucher({ type: "fixed", value: 10, minPurchase: 200 }, 100).reason, "minimum_not_met");
});

test("date keys are strict calendar dates", () => {
  assert.equal(isValidDateKey(today), true);
  assert.equal(isValidDateKey("2026-02-30"), false);
  assert.equal(isValidDateKey("19-12-2026"), false);
  const local = new Date("2026-12-18T19:00:00.000Z");
  assert.equal(getLocalDateKey(local), "2026-12-19");
  // Pakistan is UTC+5: the business date changes at 19:00 UTC, regardless
  // of the computer/browser's configured timezone.
  assert.equal(getLocalDateKey(new Date("2026-12-18T18:59:59.999Z")), "2026-12-18");
  assert.equal(getLocalDateKey(new Date("2026-12-18T19:00:00.000Z")), "2026-12-19");
  assert.equal(getLocalDateKey(new Date("2026-12-19T18:59:59.999Z")), "2026-12-19");
  assert.equal(getLocalDateKey(new Date("2026-12-19T19:00:00.000Z")), "2026-12-20");
  assert.equal(getPakistanBusinessDateKey(new Date("2026-12-19T19:00:00.000Z")), "2026-12-20");
});


test("redeemed vouchers are retained for audit history and can only be deactivated", () => {
  assert.equal(isVoucherUnusedForDeletion({ usedCount: 0 }), true);
  assert.equal(isVoucherUnusedForDeletion({ usedCount: 1 }), false);
  assert.equal(isVoucherUnusedForDeletion({ usedCount: 7 }), false);
  assert.equal(isVoucherUnusedForDeletion({ usedCount: -1 }), false);
  assert.equal(isVoucherUnusedForDeletion({ usedCount: "unknown" }), false);
});
