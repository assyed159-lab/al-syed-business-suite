import test from "node:test";
import assert from "node:assert/strict";
import {
  getReturnableQuantity,
  getReturnLineAmounts,
  calculateReturnSettlement,
  calculateExchangeSettlement
} from "../src/returnUtils.js";

test("returnable quantity never goes below zero", () => {
  assert.equal(getReturnableQuantity({ quantity: 5, returnedQuantity: 2 }), 3);
  assert.equal(getReturnableQuantity({ quantity: 2, returnedQuantity: 4 }), 0);
});

test("return line value uses the original discounted line total and cost", () => {
  const line = { quantity: 3, total: 270, cost: 150, returnedQuantity: 1 };
  assert.deepEqual(getReturnLineAmounts(line, 2), {
    quantity: 2,
    amount: 180,
    cost: 100,
    profit: 80
  });
});

test("return quantity is capped to the remaining sold quantity", () => {
  assert.equal(getReturnLineAmounts({ quantity: 2, total: 200 }, 99).quantity, 2);
  assert.equal(getReturnLineAmounts({ quantity: 2, returnedQuantity: 2, total: 200 }, 1).quantity, 0);
});

test("return first adjusts outstanding and refunds only the excess", () => {
  const settlement = calculateReturnSettlement(
    { total: 1500, received: 500, remaining: 1000, change: 0 },
    1200
  );
  assert.deepEqual(settlement, {
    ok: true,
    appliedToDue: 1000,
    refundAmount: 200,
    receivedAfterRefund: 300,
    remainingDue: 0,
    invoiceTotalAfterReturn: 300
  });
});

test("return against an unpaid invoice reduces due without issuing a refund", () => {
  const settlement = calculateReturnSettlement(
    { total: 1500, received: 0, remaining: 1500 },
    400
  );
  assert.equal(settlement.ok, true);
  assert.equal(settlement.appliedToDue, 400);
  assert.equal(settlement.refundAmount, 0);
  assert.equal(settlement.remainingDue, 1100);
});

test("rejects zero, excessive, and unsupported refunds", () => {
  assert.equal(calculateReturnSettlement({ total: 100 }, 0).ok, false);
  assert.equal(calculateReturnSettlement({ total: 100 }, 101).ok, false);
  assert.equal(calculateReturnSettlement({ total: 100, received: 20, remaining: 0 }, 50).ok, false);
});


test("exchange calculates extra amount customer must pay", () => {
  assert.deepEqual(calculateExchangeSettlement(500, 750), {
    ok: true,
    returnValue: 500,
    replacementValue: 750,
    difference: 250,
    customerPays: 250,
    customerCredit: 0
  });
});

test("exchange records customer credit when replacement costs less", () => {
  assert.deepEqual(calculateExchangeSettlement(800, 650), {
    ok: true,
    returnValue: 800,
    replacementValue: 650,
    difference: -150,
    customerPays: 0,
    customerCredit: 150
  });
});

test("exchange rejects zero or invalid values", () => {
  assert.equal(calculateExchangeSettlement(0, 100).ok, false);
  assert.equal(calculateExchangeSettlement(100, -1).ok, false);
});


test("later return uses original change amount after the first return resets live change", () => {
  const settlement = calculateReturnSettlement(
    { total: 800, received: 500, remaining: 300, change: 0, changeGiven: 200 },
    400
  );
  assert.equal(settlement.ok, true);
  assert.equal(settlement.appliedToDue, 300);
  assert.equal(settlement.refundAmount, 100);
  assert.equal(settlement.receivedAfterRefund, 200);
  assert.equal(settlement.invoiceTotalAfterReturn, 400);
});

test("legacy invoices still use change when changeGiven is absent", () => {
  const settlement = calculateReturnSettlement(
    { total: 800, received: 500, remaining: 300, change: 200 },
    400
  );
  assert.equal(settlement.ok, true);
  assert.equal(settlement.refundAmount, 100);
  assert.equal(settlement.receivedAfterRefund, 200);
});


test("return settlement rejects malformed invoice amounts instead of producing NaN totals", () => {
  for (const sale of [
    { total: NaN, received: 100, remaining: 0 },
    { total: 100, received: Infinity, remaining: 0 },
    { total: 100, received: 100, remaining: NaN },
    { total: 100, received: -1, remaining: 0 },
    { total: 100, received: 100, remaining: 0, changeGiven: -1 }
  ]) {
    assert.equal(calculateReturnSettlement(sale, 10).ok, false);
  }
});

test("return line values remain finite when imported legacy amounts are malformed", () => {
  assert.deepEqual(getReturnLineAmounts({
    quantity: Infinity,
    total: NaN,
    cost: Infinity
  }, Infinity), { quantity: 0, amount: 0, cost: 0, profit: 0 });
});

test("exchange rejects non-finite settlement values", () => {
  assert.equal(calculateExchangeSettlement(Infinity, 100).ok, false);
  assert.equal(calculateExchangeSettlement(100, NaN).ok, false);
});


test("return settlement rejects internally inconsistent invoice balances", () => {
  for (const sale of [
    { total: 100, received: 100, remaining: 101, change: 0 },
    { total: 100, received: 101, remaining: 0, change: 0 },
    { total: 100, received: 100, remaining: 0, change: 101 }
  ]) {
    assert.equal(calculateReturnSettlement(sale, 10).ok, false);
  }
});

test("later partial returns do not subtract original checkout change twice", () => {
  const firstReturn = calculateReturnSettlement(
    { total: 800, received: 500, remaining: 300, change: 200 },
    400
  );
  assert.equal(firstReturn.ok, true);
  assert.equal(firstReturn.refundAmount, 100);
  // The return RPC has reduced sales.received to 200 after the first payout.
  const secondReturn = calculateReturnSettlement(
    { total: 400, received: 200, remaining: 0, change: 200 },
    100,
    { hasPriorReturns: true }
  );
  assert.equal(secondReturn.ok, true);
  assert.equal(secondReturn.refundAmount, 100);
  assert.equal(secondReturn.receivedAfterRefund, 100);
});
