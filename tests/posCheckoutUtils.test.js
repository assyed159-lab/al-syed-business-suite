import test from "node:test";
import assert from "node:assert/strict";
import { calculatePosCheckoutTotals } from "../src/posCheckoutUtils.js";

test("cash checkout calculates exact change for Rs 1,500 bill and Rs 2,000 received", () => {
  assert.deepEqual(calculatePosCheckoutTotals({
    items: [{ price: 1500, quantity: 1 }],
    received: 2000
  }), { subtotal: 1500, total: 1500, remaining: 0, change: 500 });
});

test("partial payment records remaining due and no change", () => {
  assert.deepEqual(calculatePosCheckoutTotals({
    items: [{ price: 1000, quantity: 2 }],
    discount: 250,
    received: 500
  }), { subtotal: 2000, total: 1750, remaining: 1250, change: 0 });
});

test("full payment produces zero due and zero change", () => {
  assert.deepEqual(calculatePosCheckoutTotals({
    items: [{ price: 350, quantity: 2 }],
    received: 700
  }), { subtotal: 700, total: 700, remaining: 0, change: 0 });
});

test("discount is capped at subtotal and invalid amounts fail safely", () => {
  assert.deepEqual(calculatePosCheckoutTotals({
    items: [{ price: 100, quantity: 2 }],
    discount: 500,
    received: 0
  }), { subtotal: 200, total: 0, remaining: 0, change: 0 });
  assert.deepEqual(calculatePosCheckoutTotals({
    items: [{ price: "bad", quantity: 1 }],
    discount: Infinity,
    received: NaN
  }), { subtotal: 0, total: 0, remaining: 0, change: 0 });
});
