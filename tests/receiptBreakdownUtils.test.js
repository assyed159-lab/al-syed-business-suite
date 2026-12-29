import { calculateReceiptBreakdown, calculatePeriodTaxCollected, summarizeRefundStatusTotals } from "../src/receiptBreakdownUtils.js";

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