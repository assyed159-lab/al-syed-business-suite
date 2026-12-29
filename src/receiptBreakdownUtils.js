
export function calculatePeriodTaxCollected({ sales = [], returns = [], exchanges = [], isInRange }) {
  const returnsBySale = new Map();
  const exchangesBySale = new Map();
  for (const item of returns) {
    const key = String(item.cloudSaleId || item.saleId || "");
    if (!key) continue;
    returnsBySale.set(key, (returnsBySale.get(key) || 0) + amount(item.taxAmount));
  }
  for (const item of exchanges) {
    const key = String(item.cloudSaleId || item.saleId || "");
    if (!key) continue;
    const netChange = amount(item.returnedTaxAmount) - amount(item.replacementTaxAmount);
    exchangesBySale.set(key, (exchangesBySale.get(key) || 0) + netChange);
  }

  let total = 0;
  for (const sale of sales) {
    const key = String(sale.cloudSaleId || sale.id || "");
    const originalTax = amount(sale.taxAmount) +
      (returnsBySale.get(key) || 0) +
      (exchangesBySale.get(key) || 0);
    if (isInRange(sale)) total += originalTax;
  }
  for (const item of returns) {
    if (isInRange(item)) total -= amount(item.taxAmount);
  }
  for (const item of exchanges) {
    if (isInRange(item)) total += amount(item.replacementTaxAmount) - amount(item.returnedTaxAmount);
  }
  return Number(total.toFixed(2));
}