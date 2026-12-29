function amount(value) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function methodKey(value) {
  return String(value || "Unspecified").trim() || "Unspecified";
}

function isRefundPaid(item) {
  return ["paid", "refunded", "completed", "posted"].includes(
    String(item?.refundStatus || "").toLowerCase()
  );
}

export function calculatePaidRefundTotal(returns = [], isInRange) {
  return Number(returns.reduce((sum, item) => {
    if (!isRefundPaid(item) || amount(item.refundAmount) <= 0) return sum;
    const refundDate = item.refundedAt || item.date || item.createdAt;
    return isInRange({ ...item, date: refundDate }) ? sum + amount(item.refundAmount) : sum;
  }, 0).toFixed(2));
}

export function calculateReceiptBreakdown({ sales = [], returns = [], isInRange }) {
  const refundBySale = new Map();
  for (const item of returns) {
    const key = String(item.saleId || "");
    refundBySale.set(key, (refundBySale.get(key) || 0) + amount(item.refundAmount));
  }

  const collections = {};
  const refunds = {};
  const add = (target, method, value) => {
    const key = methodKey(method);
    target[key] = (target[key] || 0) + amount(value);
  };

  for (const sale of sales) {
    const history = Array.isArray(sale.paymentHistory) ? sale.paymentHistory : [];
    const laterTotal = history.reduce((sum, item) => sum + amount(item.amount), 0);
    if (isInRange(sale)) {
      const initial = Math.max(
        0,
        amount(sale.received ?? sale.payment) - laterTotal -
        amount(sale.changeGiven ?? sale.change) +
        (refundBySale.get(String(sale.id || "")) || 0)
      );
      add(collections, sale.paymentMethod, initial);
    }
    for (const payment of history) {
      if (isInRange(payment)) add(collections, payment.method, payment.amount);
    }
  }

  for (const item of returns) {
    if (!isRefundPaid(item) || amount(item.refundAmount) <= 0) continue;
    const refundDate = item.refundedAt || item.date || item.createdAt;
    if (isInRange({ ...item, date: refundDate })) {
      add(refunds, item.refundMethod, item.refundAmount);
    }
  }

  const methods = [...new Set([...Object.keys(collections), ...Object.keys(refunds)])].sort();
  return methods.map(method => ({
    method,
    received: Number((collections[method] || 0).toFixed(2)),
    refunded: Number((refunds[method] || 0).toFixed(2)),
    net: Number(((collections[method] || 0) - (refunds[method] || 0)).toFixed(2))
  }));
}

export function summarizeRefundStatusTotals(returns = []) {
  return (Array.isArray(returns) ? returns : []).reduce((summary, item) => {
    const value = amount(item?.refundAmount);
    if (value <= 0) return summary;
    if (isRefundPaid(item)) summary.paid += value;
    else if (String(item?.refundStatus || "").toLowerCase() === "pending_manual_refund") summary.pending += value;
    return summary;
  }, { paid: 0, pending: 0 });
}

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
