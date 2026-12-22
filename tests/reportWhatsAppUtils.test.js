import test from "node:test";
import assert from "node:assert/strict";
import { buildWhatsAppBusinessReportMessage, getStockAlertSnapshot } from "../src/reportWhatsAppUtils.js";

test("WhatsApp business report includes financial totals, dues and business activity", () => {
  const message = buildWhatsAppBusinessReportMessage({
    businessName: "HS Jewelers and cosmetics",
    periodLabel: "Today",
    generatedAt: new Date("2026-12-22T12:00:00.000Z"),
    metrics: {
      totalSales: 1500, received: 1200, customerDue: 300,
      returnTotal: 100, refundTotal: 50, grossProfit: 500,
      expenseTotal: 200, netProfit: 300, purchaseTotal: 700,
      purchasePaid: 400, supplierPaymentTotal: 100,
      totalSupplierCashPaid: 500, orders: 4, itemsSold: 7,
      expenseEntries: 2, purchaseEntries: 1, returnEntries: 1,
      cashIn: 1200, cashOut: 600, cashNet: 600
    },
    cashLedgerStatus: "ready"
  });
  assert.match(message, /HS Jewelers and cosmetics/);
  assert.match(message, /Sales: Rs\. 1,500/);
  assert.match(message, /Customer outstanding: Rs\. 300/);
  assert.match(message, /NET PROFIT: Rs\. 300/);
  assert.match(message, /Orders: 4/);
  assert.match(message, /Net movement: Rs\. 600/);
});

test("WhatsApp report does not fabricate cloud ledger totals when unavailable", () => {
  const message = buildWhatsAppBusinessReportMessage({
    metrics: { totalSales: 100, netProfit: 20 },
    cashLedgerStatus: "error"
  });
  assert.match(message, /Not available — cloud ledger did not finish loading/);
  assert.doesNotMatch(message, /Money in: Rs\. 0/);
});

test("stock alert snapshot separates out-of-stock and low-stock products", () => {
  const snapshot = getStockAlertSnapshot([
    { name: "Lipstick", quantity: 0, minimum_stock: 5 },
    { name: "Face Wash", quantity: 3, minimum_stock: 5 },
    { name: "Perfume", quantity: 12, minimum_stock: 5 }
  ]);
  assert.equal(snapshot.outOfStockCount, 1);
  assert.equal(snapshot.lowStockCount, 1);
  assert.deepEqual(snapshot.stockAlerts.map(item => item.name), ["Lipstick", "Face Wash"]);
  const message = buildWhatsAppBusinessReportMessage({
    metrics: snapshot,
    cashLedgerStatus: "error"
  });
  assert.match(message, /Out of stock: 1/);
  assert.match(message, /Below minimum stock: 1/);
  assert.match(message, /Lipstick: 0 left/);
});
