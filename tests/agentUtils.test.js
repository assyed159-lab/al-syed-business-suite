import test from "node:test";
import assert from "node:assert/strict";
import { buildLocalAgentReply, sanitizeAgentContext } from "../src/agentUtils.js";

test("local agent summarizes today's sales without changing data", () => {
  const reply = buildLocalAgentReply("Aaj ki sales kitni hain?", {
    todaySales: 1250, todayProfit: 400, todayExpenses: 100, orderCount: 2
  });
  assert.match(reply, /Rs\. 1,250/);
  assert.match(reply, /Orders: 2/);
});

test("local agent explains stock module without claiming to edit stock", () => {
  const reply = buildLocalAgentReply("Stock kitna hai?", { productCount: 7 });
  assert.match(reply, /7 products/);
  assert.match(reply, /stock change nahi karta/);
});

test("local agent explains customer module", () => {
  assert.match(buildLocalAgentReply("customer list", { customerCount: 3 }), /3 customers/);
});

test("context is allow-listed, bounded, and excludes arbitrary fields", () => {
  const safe = sanitizeAgentContext({
    todaySales: 100, customerCount: -3, secret: "do-not-send", branchName: "Main"
  });
  assert.equal(safe.todaySales, 100);
  assert.equal(safe.customerCount, 0);
  assert.equal(safe.secret, undefined);
  assert.equal(safe.currency, "PKR");
});

test("local assistant identifies itself as Hamdan Shah", () => {
  assert.match(
    buildLocalAgentReply("software mein madad chahiye"),
    /Hamdan Shah/
  );
});
