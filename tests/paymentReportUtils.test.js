import test from "node:test";
import assert from "node:assert/strict";
import { calculateReceivedForPeriod, calculateSalesPaymentDetailGap, calculateExpenseLedgerDetailGap } from "../src/paymentReportUtils.js";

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


test("cloud POS receipt is not reduced by change a second time", () => {
  const sales = [{
    id: "INV-CLOUD-1",
    cloudSaleId: "cloud-sale-1",
    date: "2026-12-01T10:00:00.000Z",
    received: 1500,
    change: 500,
    paymentHistory: []
  }];
  const result = calculateReceivedForPeriod({
    sales,
    returns: [],
    isInRange: inRange(Date.parse("2026-12-01"), Date.parse("2026-12-02"))
  });
  assert.equal(result, 1500);
});

test("cloud POS receipt with payment detail is counted once", () => {
  const sales = [{
    id: "INV-CLOUD-2",
    cloudSaleId: "cloud-sale-2",
    date: "2026-12-01T10:00:00.000Z",
    received: 1500,
    change: 500,
    paymentHistory: [{ amount: 1500, date: "2026-12-01T10:00:00.000Z" }]
  }];
  const result = calculateReceivedForPeriod({
    sales,
    returns: [],
    isInRange: inRange(Date.parse("2026-12-01"), Date.parse("2026-12-02"))
  });
  assert.equal(result, 1500);
});

test("sales payment detail gap reports only unmatched recorded receipts", () => {
  const sales = [
    { received: 1500, paymentHistory: [] },
    { received: 900, paymentHistory: [{ amount: 900 }] },
    { received: 700, paymentHistory: [{ amount: 200 }] },
    { received: 0, paymentHistory: [] },
    { received: 50, paymentHistory: [{ amount: 75 }] }
  ];
  assert.equal(calculateSalesPaymentDetailGap(sales), 2000);
});

test("sales payment detail gap safely handles absent and invalid payment history", () => {
  assert.equal(calculateSalesPaymentDetailGap([
    { received: 100 },
    { received: "bad", paymentHistory: [{ amount: "bad" }] },
    null
  ]), 100);
});


test("expense ledger gap only includes expense amounts without matching Money Out entries", () => {
  const expenses = [
    { id: "e1", amount: 100 },
    { id: "e2", amount: 250 },
    { id: "e3", amount: 80 }
  ];
  const ledger = [
    { source_table: "expenses", source_id: "e1", entry_type: "expense_payment", direction: "out", amount: 100 },
    { source_table: "expenses", source_id: "e2", entry_type: "expense_payment", direction: "out", amount: 200 },
    { source_table: "sales", source_id: "e3", entry_type: "sale_receipt", direction: "in", amount: 80 },
    { source_table: "expenses", source_id: "e3", entry_type: "expense_reversal", direction: "in", amount: 80 }
  ];
  assert.equal(calculateExpenseLedgerDetailGap(expenses, ledger), 130);
});

test("expense ledger gap safely handles missing or malformed rows", () => {
  assert.equal(calculateExpenseLedgerDetailGap([
    { id: "missing", amount: 75 },
    { id: "bad", amount: "bad" },
    null,
    { amount: 90 }
  ], []), 75);
});
