import test from "node:test";
import assert from "node:assert/strict";
import { summarizeCashAccounts } from "../src/cashLedgerAccountUtils.js";

test("keeps Cash, JazzCash, Easypaisa and Bank balances separate", () => {
  const result = summarizeCashAccounts([
    { direction: "in", amount: 1500, payment_method: "Cash" },
    { direction: "out", amount: 200, payment_method: "Cash" },
    { direction: "in", amount: 900, payment_method: "JazzCash" },
    { direction: "out", amount: 100, payment_method: "Bank" },
    { direction: "in", amount: 500, payment_method: "Easypaisa" }
  ]);
  assert.deepEqual(result, [
    { paymentMethod: "Bank", moneyIn: 0, moneyOut: 100, balance: -100, entries: 1 },
    { paymentMethod: "Cash", moneyIn: 1500, moneyOut: 200, balance: 1300, entries: 2 },
    { paymentMethod: "Easypaisa", moneyIn: 500, moneyOut: 0, balance: 500, entries: 1 },
    { paymentMethod: "JazzCash", moneyIn: 900, moneyOut: 0, balance: 900, entries: 1 }
  ]);
});

test("ignores pending, rejected, invalid and unknown-direction rows", () => {
  const result = summarizeCashAccounts([
    { direction: "in", amount: 100, payment_method: "Cash", status: "pending" },
    { direction: "out", amount: 100, payment_method: "Cash", status: "rejected" },
    { direction: "unknown", amount: 500, payment_method: "Cash" },
    { direction: "in", amount: "bad", payment_method: "Cash" },
    { direction: "in", amount: 250, payment_method: "Cash" }
  ]);
  assert.deepEqual(result, [
    { paymentMethod: "Cash", moneyIn: 250, moneyOut: 0, balance: 250, entries: 1 }
  ]);
});

test("uses integer cents for financial arithmetic", () => {
  const result = summarizeCashAccounts([
    { direction: "in", amount: 0.1, payment_method: "Cash" },
    { direction: "in", amount: 0.2, payment_method: "Cash" },
    { direction: "out", amount: 0.1, payment_method: "Cash" }
  ]);
  assert.equal(result[0].balance, 0.2);
});
