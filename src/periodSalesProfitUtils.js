const number = value => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const positive = value => Math.max(0, number(value));

function getReturnProfit(record) {
  return (Array.isArray(record?.items) ? record.items : []).reduce(
    (sum, item) => sum + number(item?.profit),
    0
  );
}

function getExchangeProfit(record) {
  return (Array.isArray(record?.replacementItems) ? record.replacementItems : []).reduce(
    (sum, item) => sum + number(item?.profit),
    0
  );
}

/**
 * Attributes sales, returns and exchange replacements to the dates on which
 * those events occurred, while reconstructing the original sale values stored
 * on invoices that are updated when a return or exchange is processed.
 */
export function calculatePeriodSalesAndProfit({ sales = [], returns = [], exchanges = [], isInRange = () => true } = {}) {
  const saleRows = Array.isArray(sales) ? sales : [];
  const returnRows = Array.isArray(returns) ? returns : [];
  const exchangeRows = Array.isArray(exchanges) ? exchanges : [];
  const exchangeProfitBySale = new Map();
  for (const exchange of exchangeRows) {
    const key = String(exchange?.saleId ?? "");
    exchangeProfitBySale.set(key, (exchangeProfitBySale.get(key) || 0) + getExchangeProfit(exchange));
  }

  const originalSales = saleRows.filter(isInRange).reduce((summary, sale) => {
    const key = String(sale?.id ?? "");
    summary.revenue += Math.max(0, number(sale?.total) + positive(sale?.returnedTotal) - positive(sale?.exchangedTotal));
    summary.profit += number(sale?.profit) + number(sale?.returnedProfit) - (exchangeProfitBySale.get(key) || 0);
    return summary;
  }, { revenue: 0, profit: 0 });

  const periodReturns = returnRows.filter(isInRange).reduce((summary, record) => {
    summary.revenue += positive(record?.amount);
    summary.profit += getReturnProfit(record);
    return summary;
  }, { revenue: 0, profit: 0 });

  const periodExchanges = exchangeRows.filter(isInRange).reduce((summary, record) => {
    summary.revenue += positive(record?.replacementValue);
    summary.profit += getExchangeProfit(record);
    return summary;
  }, { revenue: 0, profit: 0 });

  return {
    revenue: Number((originalSales.revenue - periodReturns.revenue + periodExchanges.revenue).toFixed(2)),
    profit: Number((originalSales.profit - periodReturns.profit + periodExchanges.profit).toFixed(2))
  };
}
