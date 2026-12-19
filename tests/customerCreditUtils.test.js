import test from "node:test";
import assert from "node:assert/strict";
import { getCustomerCreditBalance, summarizeCustomerCredits, getUnassignedCreditBalance } from "../src/customerCreditUtils.js";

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
