import test from "node:test";
import assert from "node:assert/strict";
import { calculateLoyaltyPoints } from "../src/loyaltyUtils.js";

test("loyalty points are based on net retained invoice value", () => {
  assert.equal(calculateLoyaltyPoints(1250, "CUS-1"), 12);
  assert.equal(calculateLoyaltyPoints(950, "CUS-1"), 9);
  assert.equal(calculateLoyaltyPoints(0, "CUS-1"), 0);
});

test("walk-in sales do not earn customer loyalty points", () => {
  assert.equal(calculateLoyaltyPoints(5000, null), 0);
});

test("invalid invoice totals do not earn points", () => {
  assert.equal(calculateLoyaltyPoints("not-a-number", "CUS-1"), 0);
  assert.equal(calculateLoyaltyPoints(-100, "CUS-1"), 0);
});
