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
