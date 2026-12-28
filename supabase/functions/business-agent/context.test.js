import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeBusinessAgentContext } from "./context.js";

test("server context keeps only allow-listed dashboard fields", () => {
  const safe = sanitizeBusinessAgentContext({
    todaySales: 1250,
    customerCount: 8,
    branchName: "Main",
    customerNames: ["private name"],
    phone: "03000000000",
    invoiceLines: [{ item: "private item" }],
    accessToken: "secret"
  });
  assert.deepEqual(safe, {
    currency: "PKR",
    todaySales: 1250,
    todayProfit: 0,
    todayExpenses: 0,
    productCount: 0,
    customerCount: 8,
    orderCount: 0,
    branchName: "Main"
  });
});

test("server context clamps invalid, negative, and oversized numeric values", () => {
  const safe = sanitizeBusinessAgentContext({
    todaySales: -1,
    todayProfit: Number.POSITIVE_INFINITY,
    todayExpenses: "not-a-number",
    productCount: 1e30,
    customerCount: null,
    orderCount: 4
  });
  assert.equal(safe.todaySales, 0);
  assert.equal(safe.todayProfit, 0);
  assert.equal(safe.todayExpenses, 0);
  assert.equal(safe.productCount, 1e12);
  assert.equal(safe.customerCount, 0);
  assert.equal(safe.orderCount, 4);
});

test("server context rejects array payloads and bounds branch labels", () => {
  assert.deepEqual(sanitizeBusinessAgentContext(["private"]), {
    currency: "PKR",
    todaySales: 0,
    todayProfit: 0,
    todayExpenses: 0,
    productCount: 0,
    customerCount: 0,
    orderCount: 0,
    branchName: ""
  });
  assert.equal(sanitizeBusinessAgentContext({ branchName: "x".repeat(120) }).branchName.length, 80);
});
