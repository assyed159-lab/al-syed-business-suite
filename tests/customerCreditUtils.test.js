import test from "node:test";
import assert from "node:assert/strict";
import { getCustomerCreditBalance, summarizeCustomerCredits, getUnassignedCreditBalance, applyStoreCreditToInvoice } from "../src/customerCreditUtils.js";

const records = [
  { customerId: "c1", amount: 900, remaining: 500, status: "open" },
  { customerId: "c1", amount: 200, status: "open" },
  { customerId: "c2", amount: 300, remaining: 300, status: "open" },
  { customerId: "c1", amount: 100, remaining: 100, status: "closed" },
  { customerId: null, amount: 75, remaining: 75, status: "open" }
];

test("customer credit balance uses remaining balance and ignores closed credits", () => {
  assert.equal(getCustomerCreditBalance(records, "c1"), 700);
  assert.equal(getCustomerCreditBalance(records, "c2"), 300);
  assert.equal(getCustomerCreditBalance(records, null), 0);
});

test("credit summary groups balances by stable customer ID", () => {
  const summary = summarizeCustomerCredits(records);
  assert.equal(summary.get("c1"), 700);
  assert.equal(summary.get("c2"), 300);
  assert.equal(summary.has(""), false);
});

test("unassigned credits are not silently attached to a customer", () => {
  assert.equal(getUnassignedCreditBalance(records), 75);
});

test("store credit applies to matching customer's invoice without counting as cash received", () => {
  const credits = [{ id: "cr1", customerId: "c1", amount: 800, remaining: 800, status: "open" }];
  const sales = [{ id: "inv1", customerId: "c1", total: 1200, received: 200, remaining: 1000 }];
  const result = applyStoreCreditToInvoice({ credits, sales, creditId: "cr1", saleId: "inv1", customerId: "c1", amount: 500, date: "2026-12-19T00:00:00.000Z" });
  assert.equal(result.ok, true);
  assert.equal(result.remainingCredit, 300);
  assert.equal(result.remainingDue, 500);
  assert.equal(result.sales[0].received, 200);
  assert.equal(result.sales[0].remaining, 500);
  assert.equal(result.credits[0].redemptions[0].amount, 500);
});

test("store credit cannot be applied across customers or beyond due/credit", () => {
  const credits = [{ id: "cr1", customerId: "c1", amount: 100, remaining: 100, status: "open" }];
  const sales = [{ id: "inv1", customerId: "c2", total: 50, received: 0, remaining: 50 }];
  assert.equal(applyStoreCreditToInvoice({ credits, sales, creditId: "cr1", saleId: "inv1", customerId: "c1", amount: 10 }).error, "customer_mismatch");
  const ownSales = [{ ...sales[0], customerId: "c1" }];
  assert.equal(applyStoreCreditToInvoice({ credits, sales: ownSales, creditId: "cr1", saleId: "inv1", customerId: "c1", amount: 101 }).error, "invalid_amount");
});
