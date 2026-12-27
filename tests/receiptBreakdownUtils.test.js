import test from "node:test";
import assert from "node:assert/strict";
import { calculateReceiptBreakdown, calculatePeriodTaxCollected, summarizeRefundStatusTotals } from "../src/receiptBreakdownUtils.js";

const all = () => true;

test("groups initial and later receipts by payment method", () => {
  const sales = [{
    id: "INV-1", received: 900, change: 100, paymentMethod: "Cash",
    paymentHistory: [{ amount: 200, method: "JazzCash", date: "2026-12-18" }]
  }];
  assert.deepEqual(calculateReceiptBreakdown({ sales, returns: [], isInRange: all }), [
    { method: "Cash", received: 600, refunded: 0, net: 600 },
    { method: "JazzCash", received: 200, refunded: 0, net: 200 }
  ]);
});

test("shows paid refunds against their selected payment method", () => {
  const sales = [{ id: "INV-2", received: 750, paymentMethod: "Cash" }];
  const returns = [{
    saleId: "INV-2", refundAmount: 250, refundMethod: "Easypaisa",
    refundStatus: "paid", date: "2026-12-17", refundedAt: "2026-12-18"
  }];
  assert.deepEqual(calculateReceiptBreakdown({ sales, returns, isInRange: all }), [
    { method: "Cash", received: 1000, refunded: 0, net: 1000 },
    { method: "Easypaisa", received: 0, refunded: 250, net: -250 }
  ]);
});

test("does not count a pending manual refund as money already refunded", () => {
  const sales = [{ id: "INV-3", received: 750, paymentMethod: "Cash" }];
  const returns = [{
    saleId: "INV-3", refundAmount: 250, refundMethod: "Easypaisa",
    refundStatus: "pending_manual_refund", date: "2026-12-18"
  }];
  assert.deepEqual(calculateReceiptBreakdown({ sales, returns, isInRange: all }), [
    { method: "Cash", received: 1000, refunded: 0, net: 1000 }
  ]);
});

test("attributes a paid refund to its actual payout date", () => {
  const sales = [{ id: "INV-4", received: 750, paymentMethod: "Cash" }];
  const returns = [{
    saleId: "INV-4", refundAmount: 250, refundMethod: "Bank",
    refundStatus: "paid", date: "2026-12-10", refundedAt: "2026-12-18"
  }];
  const onReturnDate = record => String(record.date || "").startsWith("2026-12-10");
  const onPayoutDate = record => String(record.date || "").startsWith("2026-12-18");
  const earlier = calculateReceiptBreakdown({ sales, returns, isInRange: onReturnDate });
  const payout = calculateReceiptBreakdown({ sales, returns, isInRange: onPayoutDate });
  assert.deepEqual(earlier, []);
  assert.deepEqual(payout, [
    { method: "Bank", received: 0, refunded: 250, net: -250 }
  ]);
});

test("attributes receipts and refunds only to selected period", () => {
  const sales = [{
    id: "INV-5", received: 500, paymentMethod: "Cash", date: "2026-12-01",
    paymentHistory: [{ amount: 300, method: "Bank", date: "2026-12-18" }]
  }];
  const inPeriod = record => String(record.date || "").startsWith("2026-12-18");
  const rows = calculateReceiptBreakdown({ sales, returns: [], isInRange: inPeriod });
  assert.deepEqual(rows, [{ method: "Bank", received: 300, refunded: 0, net: 300 }]);
});

test("paid refund total excludes pending refunds and uses payout date", async () => {
  const { calculatePaidRefundTotal } = await import("../src/receiptBreakdownUtils.js");
  const returns = [
    { refundAmount: 100, refundStatus: "pending_manual_refund", date: "2026-12-18" },
    { refundAmount: 200, refundStatus: "paid", date: "2026-12-10", refundedAt: "2026-12-18" }
  ];
  const onReturnDate = record => record.date === "2026-12-10";
  const onPayoutDate = record => record.date === "2026-12-18";
  assert.equal(calculatePaidRefundTotal(returns, onReturnDate), 0);
  assert.equal(calculatePaidRefundTotal(returns, onPayoutDate), 200);
});

test("refund status summary separates paid payouts from pending manual refunds", () => {
  const summary = summarizeRefundStatusTotals([
    { refundAmount: 300, refundStatus: "pending_manual_refund" },
    { refundAmount: 150, refundStatus: "paid" },
    { refundAmount: 75, refundStatus: "completed" },
    { refundAmount: 90, refundStatus: "not_required" },
    { refundAmount: -20, refundStatus: "paid" }
  ]);
  assert.deepEqual(summary, { paid: 225, pending: 300 });
});

test("tax collection is attributed to sale, return, and exchange dates without double counting", () => {
  const sales = [{
    id: "INV-TAX",
    cloudSaleId: "sale-tax-1",
    // The RPC updates sales.tax_amount to the remaining tax after return/exchange.
    // Here 108 = 135 original - 36 returned - 18 exchanged + 27 replacement.
    taxAmount: 108,
    date: "2026-12-01"
  }];
  const returns = [{
    saleId: "INV-TAX",
    cloudSaleId: "sale-tax-1",
    taxAmount: 36,
    date: "2026-12-10"
  }];
  const exchanges = [{
    saleId: "INV-TAX",
    cloudSaleId: "sale-tax-1",
    returnedTaxAmount: 18,
    replacementTaxAmount: 27,
    date: "2026-12-18"
  }];
  const onSaleDate = record => String(record.date || "").startsWith("2026-12-01");
  const onReturnDate = record => String(record.date || "").startsWith("2026-12-10");
  const onExchangeDate = record => String(record.date || "").startsWith("2026-12-18");
  assert.equal(calculatePeriodTaxCollected({ sales, returns, exchanges, isInRange: onSaleDate }), 135);
  assert.equal(calculatePeriodTaxCollected({ sales, returns, exchanges, isInRange: onReturnDate }), -36);
  assert.equal(calculatePeriodTaxCollected({ sales, returns, exchanges, isInRange: onExchangeDate }), 9);
  assert.equal(calculatePeriodTaxCollected({ sales, returns, exchanges, isInRange: () => true }), 108);
});
