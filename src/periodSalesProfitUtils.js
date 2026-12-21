const number = value => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const positive = value => Math.max(0, number(value));

const itemProfit = item => {
  const explicit = Number(item?.profit);
  return Number.isFinite(explicit)
    ? explicit
    : number(item?.amount) - number(item?.cost);
};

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

function getExchangeReturnedProfit(record) {
  return (Array.isArray(record?.returnedItems) ? record.returnedItems : []).reduce(
    (sum, item) => sum + number(item?.profit),
    0
  );
}

/**
 * Cloud sales rows are updated in place by returns and exchanges. Rebuild the
 * original sale totals for date-based reporting, then attribute each return
 * and replacement to its own event date.
 */
export function prepareCloudDashboardRecords({ sales = [], returns = [], exchanges = [] } = {}) {
  const normalizedReturns = (Array.isArray(returns) ? returns : []).map(record => ({
    ...record,
    items: (Array.isArray(record?.items) ? record.items : []).map(item => ({
      ...item,
      profit: itemProfit(item)
    }))
  }));

  const normalizedExchanges = (Array.isArray(exchanges) ? exchanges : []).map(record => {
    const items = Array.isArray(record?.items) ? record.items : [];
    return {
      ...record,
      replacementItems: items
        .filter(item => item?.type === "replacement")
        .map(item => ({ ...item, profit: itemProfit(item) })),
      returnedItems: items
        .filter(item => item?.type === "returned")
        .map(item => ({ ...item, profit: itemProfit(item) }))
    };
  });

  const adjustmentsBySale = new Map();
  const getAdjustment = saleId => {
    const key = String(saleId ?? "");
    if (!adjustmentsBySale.has(key)) {
      adjustmentsBySale.set(key, { returnedTotal: 0, returnedProfit: 0, exchangedTotal: 0 });
    }
    return adjustmentsBySale.get(key);
  };

  for (const record of normalizedReturns) {
    const adjustment = getAdjustment(record?.saleId);
    adjustment.returnedTotal += positive(record?.amount);
    adjustment.returnedProfit += getReturnProfit(record);
  }

  for (const record of normalizedExchanges) {
    const adjustment = getAdjustment(record?.saleId);
    adjustment.returnedTotal += positive(record?.returnValue);
    adjustment.returnedProfit += getExchangeReturnedProfit(record);
    adjustment.exchangedTotal += positive(record?.replacementValue);
  }

  const normalizedSales = (Array.isArray(sales) ? sales : []).map(sale => {
    const adjustment = adjustmentsBySale.get(String(sale?.id ?? "")) || {};
    return {
      ...sale,
      returnedTotal: number(sale?.returnedTotal) + number(adjustment.returnedTotal),
      returnedProfit: number(sale?.returnedProfit) + number(adjustment.returnedProfit),
      exchangedTotal: number(sale?.exchangedTotal) + number(adjustment.exchangedTotal)
    };
  });

  return {
    sales: normalizedSales,
    returns: normalizedReturns,
    exchanges: normalizedExchanges
  };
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
    summary.revenue += positive(record?.replacementValue) - positive(record?.returnValue);
    summary.profit += getExchangeProfit(record) - getExchangeReturnedProfit(record);
    return summary;
  }, { revenue: 0, profit: 0 });

  return {
    revenue: Number((originalSales.revenue - periodReturns.revenue + periodExchanges.revenue).toFixed(2)),
    profit: Number((originalSales.profit - periodReturns.profit + periodExchanges.profit).toFixed(2))
  };
}
