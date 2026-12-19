import test from "node:test";
import assert from "node:assert/strict";
import { calculateReceiptBreakdown } from "../src/receiptBreakdownUtils.js";

const all = () => true;

test("groups initial and later receipts by payment method", () => {
  const sales = [{
    id: "INV-1", received: 700, change: 100, paymentMethod: "Cash",
    paymentHistory: [{ amount: 200, method: "JazzCash", date: "2026-12-18" }]
  }];
  assert.deepEqual(calculateReceiptBreakdown({ sales, returns: [], isInRange: all }), [
    { method: "Cash", received: 600, refunded: 0, net: 600 },
    { method: "JazzCash", received: 200, refunded: 0, net: 200 }
  ]);
});

test("shows refunds against their selected payment method", () => {
  const sales = [{ id: "INV-2", received: 1000, paymentMethod: "Cash" }];
  const returns = [{ saleId: "INV-2", refundAmount: 250, refundMethod: "Easypaisa", date: "2026-12-18" }];
  assert.deepEqual(calculateReceiptBreakdown({ sales, returns, isInRange: all }), [
    { method: "Cash", received: 1000, refunded: 0, net: 1000 },
    { method: "Easypaisa", received: 0, refunded: 250, net: -250 }
  ]);
});

test("attributes receipts and refunds only to selected period", () => {
  const sales = [{
    id: "INV-3", received: 500, paymentMethod: "Cash", date: "2026-12-01",
    paymentHistory: [{ amount: 300, method: "Bank", date: "2026-12-18" }]
  }];
  const inPeriod = record => String(record.date || "").startsWith("2026-12-18");
  const rows = calculateReceiptBreakdown({ sales, returns: [], isInRange: inPeriod });
  assert.deepEqual(rows, [{ method: "Bank", received: 300, refunded: 0, net: 300 }]);
});
