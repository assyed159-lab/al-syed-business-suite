function amount(value) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function calculateReceivedForPeriod({ sales = [], returns = [], isInRange }) {
  const refundsBySale = new Map();
  for (const item of returns) {
    const key = String(item.saleId || "");
    refundsBySale.set(key, (refundsBySale.get(key) || 0) + amount(item.refundAmount));
  }

  const initialReceipts = sales.reduce((sum, sale) => {
    if (!isInRange(sale)) return sum;
    const laterPayments = (Array.isArray(sale.paymentHistory) ? sale.paymentHistory : [])
      .reduce((total, payment) => total + amount(payment.amount), 0);
    const originalReceipt = Math.max(
      0,
      amount(sale.received ?? sale.payment) - laterPayments - amount(sale.changeGiven ?? sale.change) + (refundsBySale.get(String(sale.id || "")) || 0)
    );
    return sum + originalReceipt;
  }, 0);

  const laterReceipts = sales.reduce((sum, sale) => {
    return sum + (Array.isArray(sale.paymentHistory) ? sale.paymentHistory : [])
      .filter(payment => isInRange(payment))
      .reduce((total, payment) => total + amount(payment.amount), 0);
  }, 0);

  return Number((initialReceipts + laterReceipts).toFixed(2));
}
