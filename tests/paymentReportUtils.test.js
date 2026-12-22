import test from "node:test";
import assert from "node:assert/strict";
import { calculateReceivedForPeriod } from "../src/paymentReportUtils.js";

const inRange = (start, end) => record => {
  const value = new Date(record.date || record.createdAt).getTime();
  return Number.isFinite(value) && value >= start && value <= end;
};

test("initial receipt is attributed to invoice date and later payment to collection date", () => {
  const sales = [{
    id: "INV-1",
    date: "2026-12-01T10:00:00.000Z",
    received: 900,
    paymentHistory: [{ amount: 400, date: "2026-12-10T10:00:00.000Z" }]
  }];
  const dec1 = calculateReceivedForPeriod({ sales, returns: [], isInRange: inRange(Date.parse("2026-12-01"), Date.parse("2026-12-05")) });
  const dec10 = calculateReceivedForPeriod({ sales, returns: [], isInRange: inRange(Date.parse("2026-12-09"), Date.parse("2026-12-11")) });
  assert.equal(dec1, 500);
  assert.equal(dec10, 400);
});

test("refund is added back to reconstruct original receipts, not counted as a receipt", () => {
  const sales = [{
    id: "INV-2",
    date: "2026-12-01T10:00:00.000Z",
    received: 700,
    paymentHistory: [{ amount: 200, date: "2026-12-10T10:00:00.000Z" }]
  }];
  const returns = [{ saleId: "INV-2", refundAmount: 300, date: "2026-12-15T10:00:00.000Z" }];
  const result = calculateReceivedForPeriod({ sales, returns, isInRange: inRange(Date.parse("2026-12-01"), Date.parse("2026-12-02")) });
  assert.equal(result, 800);
});

test("later payment for an older invoice appears in current period", () => {
  const sales = [{
    id: "INV-3",
    date: "2026-11-01T10:00:00.000Z",
    received: 250,
    paymentHistory: [{ amount: 250, date: "2026-12-18T10:00:00.000Z" }]
  }];
  const result = calculateReceivedForPeriod({ sales, returns: [], isInRange: inRange(Date.parse("2026-12-18"), Date.parse("2026-12-19")) });
  assert.equal(result, 250);
});

test("cash change is excluded from actual received collections", () => {
  const sales = [{
    id: "INV-4",
    date: "2026-12-01T10:00:00.000Z",
    received: 1200,
    change: 200
  }];
  const result = calculateReceivedForPeriod({
    sales,
    returns: [],
    isInRange: inRange(Date.parse("2026-12-01"), Date.parse("2026-12-02"))
  });
  assert.equal(result, 1000);
});

test("original change remains excluded after a return resets the live change field", () => {
  const sales = [{
    id: "INV-5",
    date: "2026-12-01T10:00:00.000Z",
    received: 700,
    change: 0,
    changeGiven: 200
  }];
  const result = calculateReceivedForPeriod({
    sales,
    returns: [],
    isInRange: inRange(Date.parse("2026-12-01"), Date.parse("2026-12-02"))
  });
  assert.equal(result, 500);
});


test("cloud sale without payment detail keeps its already-applied receipt amount", () => {
  const sales = [{
    id: "INV-CLOUD-1",
    cloudSaleId: "00000000-0000-4000-8000-000000000001",
    date: "2026-12-01T10:00:00.000Z",
    received: 1000,
    change: 200,
    paymentHistory: []
  }];
  const result = calculateReceivedForPeriod({
    sales,
    returns: [],
    isInRange: inRange(Date.parse("2026-12-01"), Date.parse("2026-12-02"))
  });
  assert.equal(result, 1000);
});

test("cloud sale with payment detail is counted from the payment record without deducting change twice", () => {
  const sales = [{
    id: "INV-CLOUD-2",
    cloudSaleId: "00000000-0000-4000-8000-000000000002",
    date: "2026-12-01T10:00:00.000Z",
    received: 1000,
    change: 200,
    paymentHistory: [{ amount: 1000, date: "2026-12-01T10:00:00.000Z" }]
  }];
  const result = calculateReceivedForPeriod({
    sales,
    returns: [],
    isInRange: inRange(Date.parse("2026-12-01"), Date.parse("2026-12-02"))
  });
  assert.equal(result, 1000);
});
