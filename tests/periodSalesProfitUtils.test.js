import test from "node:test";
import assert from "node:assert/strict";
import { calculatePeriodSalesAndProfit } from "../src/periodSalesProfitUtils.js";

const range = date => record => String(record?.date || "").slice(0, 10) === date;

test("returns and exchange replacements are attributed to their actual event date", () => {
  const sales = [{
    id: "INV-1", date: "2026-12-01", total: 1100, returnedTotal: 200, exchangedTotal: 300,
    profit: 440, returnedProfit: 80
  }];
  const returns = [{
    id: "RET-1", saleId: "INV-1", date: "2026-12-18", amount: 200,
    items: [{ profit: 80 }]
  }];
  const exchanges = [{
    id: "EXC-1", saleId: "INV-1", date: "2026-12-18", replacementValue: 300,
    replacementItems: [{ profit: 120 }]
  }];
  assert.deepEqual(calculatePeriodSalesAndProfit({ sales, returns, exchanges, isInRange: range("2026-12-01") }), { revenue: 1000, profit: 400 });
  assert.deepEqual(calculatePeriodSalesAndProfit({ sales, returns, exchanges, isInRange: range("2026-12-18") }), { revenue: 100, profit: 40 });
  assert.deepEqual(calculatePeriodSalesAndProfit({ sales, returns, exchanges, isInRange: () => true }), { revenue: 1100, profit: 440 });
});

test("period totals safely handle missing arrays and invalid values", () => {
  assert.deepEqual(calculatePeriodSalesAndProfit({ sales: null, returns: null, exchanges: null }), { revenue: 0, profit: 0 });
});

test("cloud dashboard reconstructs invoice values after returns and exchanges", async () => {
  const { prepareCloudDashboardRecords } = await import("../src/periodSalesProfitUtils.js");
  const normalized = prepareCloudDashboardRecords({
    sales: [{
      id: "INV-CLOUD-1",
      date: "2026-12-01",
      total: 850,
      profit: 340
    }],
    returns: [{
      id: "RET-CLOUD-1",
      saleId: "INV-CLOUD-1",
      date: "2026-12-18",
      amount: 200,
      items: [{ amount: 200, cost: 120 }]
    }],
    exchanges: [{
      id: "EXC-CLOUD-1",
      saleId: "INV-CLOUD-1",
      date: "2026-12-18",
      returnValue: 100,
      replacementValue: 150,
      items: [
        { type: "returned", amount: 100, cost: 60 },
        { type: "replacement", amount: 150, cost: 90 }
      ]
    }]
  });

  assert.deepEqual(
    {
      returnedTotal: normalized.sales[0].returnedTotal,
      returnedProfit: normalized.sales[0].returnedProfit,
      exchangedTotal: normalized.sales[0].exchangedTotal,
      returnedExchangeProfit: normalized.exchanges[0].returnedItems[0].profit,
      replacementProfit: normalized.exchanges[0].replacementItems[0].profit
    },
    {
      returnedTotal: 300,
      returnedProfit: 120,
      exchangedTotal: 150,
      returnedExchangeProfit: 40,
      replacementProfit: 60
    }
  );

  assert.deepEqual(
    calculatePeriodSalesAndProfit({ ...normalized, isInRange: () => true }),
    { revenue: 850, profit: 340 }
  );
  assert.deepEqual(
    calculatePeriodSalesAndProfit({ ...normalized, isInRange: range("2026-12-01") }),
    { revenue: 1000, profit: 400 }
  );
  assert.deepEqual(
    calculatePeriodSalesAndProfit({ ...normalized, isInRange: range("2026-12-18") }),
    { revenue: -150, profit: -60 }
  );
});
