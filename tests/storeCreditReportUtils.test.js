import test from "node:test";
import assert from "node:assert/strict";
import { getStoreCreditApplications, summarizeStoreCreditApplications } from "../src/storeCreditReportUtils.js";

const sales = [
  { id: "I-1", customer: "Ali", storeCreditHistory: [
    { id: "u1", saleId: "I-1", creditId: "c1", amount: 250, date: "2026-12-10" },
    { id: "u2", saleId: "I-1", creditId: "c2", amount: 100, date: "2026-12-12" }
  ] },
  { id: "I-2", customer: "Sara", storeCreditHistory: [{ id: "u3", amount: 500, date: "2026-11-30" }] }
];

test("store credit report lists applications on their redemption date", () => {
  const rows = getStoreCreditApplications(sales, item => item.date >= "2026-12-01");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].customer, "Ali");
  assert.equal(rows[1].amount, 100);
  assert.equal(summarizeStoreCreditApplications(rows), 350);
});

test("store credit reporting is non-cash and ignores invalid amounts", () => {
  const rows = getStoreCreditApplications([{ id: "I-3", storeCreditHistory: [
    { amount: -20, date: "2026-12-01" }, { amount: "bad", date: "2026-12-01" }
  ] }], () => true);
  assert.equal(summarizeStoreCreditApplications(rows), 0);
});
