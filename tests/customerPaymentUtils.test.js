import test from "node:test";
import assert from "node:assert/strict";
import { applyCustomerPaymentToInvoice } from "../src/customerPaymentUtils.js";

test("customer payment reduces the current due, preserving prior store-credit applications", () => {
  const sale = { id: "I1", total: 1000, received: 200, remaining: 500, storeCreditApplied: 300 };
  const result = applyCustomerPaymentToInvoice({
    sale,
    amount: 100,
    payment: { id: "P1", amount: 100, method: "Cash", date: "2026-12-19T10:00:00Z" }
  });
  assert.equal(result.ok, true);
  assert.equal(result.sale.received, 300);
  assert.equal(result.sale.remaining, 400);
  assert.equal(result.sale.storeCreditApplied, 300);
});

test("customer payment cannot exceed the latest outstanding balance", () => {
  const result = applyCustomerPaymentToInvoice({
    sale: { id: "I2", total: 1000, received: 200, remaining: 100 },
    amount: 101,
    payment: { id: "P2", amount: 101, method: "Cash", date: "2026-12-19" }
  });
  assert.deepEqual(result, { ok: false, error: "exceeds_outstanding" });
});

test("customer payment validates cents and preserves payment history", () => {
  const result = applyCustomerPaymentToInvoice({
    sale: { id: "I3", received: 0, remaining: 50, paymentHistory: [{ id: "P0", amount: 10 }] },
    amount: 12.35,
    payment: { id: "P3", amount: 12.35, method: "JazzCash", date: "2026-12-19" }
  });
  assert.equal(result.ok, true);
  assert.equal(result.sale.received, 12.35);
  assert.equal(result.sale.remaining, 37.65);
  assert.equal(result.sale.paymentHistory.length, 2);
});
