import test from "node:test";
import assert from "node:assert/strict";
import { getPakistanDateKey, getRequiredCashRegisterClosingMethods, validateCashRegisterClosing } from "../src/cashRegisterClosingUtils.js";

const base = {
  closingDate: "2026-12-31",
  closingCounts: { cash: "100" },
  closingHistory: [],
  ledgerSummary: { methods: [{ payment_method: "cash", balance: 100 }] }
};

test("daily closing fails closed when the ledger summary is unavailable", () => {
  for (const ledgerSummary of [null, undefined, {}]) {
    assert.match(validateCashRegisterClosing({ ...base, ledgerSummary }), /ledger summary load nahi hui/i);
  }
});

test("daily closing always requires a physical cash count", () => {
  assert.deepEqual(getRequiredCashRegisterClosingMethods({ methods: [] }), ["cash"]);
  assert.match(validateCashRegisterClosing({ ...base, closingCounts: { cash: "" } }), /physical cash count/i);
});

test("daily closing requires a count for every non-zero ledger account", () => {
  const ledgerSummary = { methods: [
    { payment_method: "cash", balance: 100 },
    { payment_method: "jazzcash", balance: 25 },
    { payment_method: "bank", balance: 0 }
  ] };
  assert.deepEqual(getRequiredCashRegisterClosingMethods(ledgerSummary), ["cash", "jazzcash"]);
  assert.match(validateCashRegisterClosing({ ...base, ledgerSummary }), /jazzcash/i);
  assert.equal(validateCashRegisterClosing({ ...base, ledgerSummary, closingCounts: { cash: "100", jazzcash: "25" } }), "");
});

test("daily closing blocks duplicate branch-date submission already in loaded history", () => {
  const closingHistory = [{ closing_date: "2026-12-31" }];
  assert.match(validateCashRegisterClosing({ ...base, closingHistory }), /already|pehle se save/i);
});

test("daily closing rejects negative, non-finite and excessive counted amounts", () => {
  for (const cash of ["-1", "NaN", "Infinity", "1000000000000"]) {
    assert.match(validateCashRegisterClosing({ ...base, closingCounts: { cash } }), /counted amount/i);
  }
});

test("daily closing requires a date", () => {
  assert.match(validateCashRegisterClosing({ ...base, closingDate: "" }), /date/i);
});


test("Pakistan business date helper uses Asia/Karachi calendar date", () => {
  assert.equal(getPakistanDateKey(new Date("2026-12-31T20:30:00.000Z")), "2027-01-01");
});

test("daily closing rejects a future Pakistan business date before RPC submission", () => {
  const tomorrow = (() => {
    const [year, month, day] = getPakistanDateKey().split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    return next.toISOString().slice(0, 10);
  })();
  assert.match(validateCashRegisterClosing({ ...base, closingDate: tomorrow }), /future date/i);
});
