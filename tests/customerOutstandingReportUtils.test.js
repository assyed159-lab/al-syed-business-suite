import test from "node:test";
import assert from "node:assert/strict";
import { calculateCurrentCustomerOutstanding } from "../src/customerOutstandingReportUtils.js";

test("current customer outstanding includes open invoices from every date", () => {
  const sales = [
    { id: "old", date: "2026-01-10", remaining: 1250 },
    { id: "current", date: "2026-12-19", remaining: 300 },
    { id: "paid", date: "2026-12-19", remaining: 0 }
  ];
  assert.equal(calculateCurrentCustomerOutstanding(sales), 1550);
});

test("current customer outstanding ignores invalid and negative balances", () => {
  assert.equal(calculateCurrentCustomerOutstanding([
    { remaining: "200.25" }, { remaining: -50 }, { remaining: "invalid" }, null
  ]), 200.25);
});

test("current customer outstanding safely handles non-array input", () => {
  assert.equal(calculateCurrentCustomerOutstanding(null), 0);
});
