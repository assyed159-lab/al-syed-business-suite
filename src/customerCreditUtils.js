const amount = value => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Number(number.toFixed(2)) : 0;
};

export function getCustomerCreditBalance(records, customerId) {
  if (customerId == null || String(customerId) === "") return 0;
  return (Array.isArray(records) ? records : []).reduce((sum, record) => {
    if (String(record.customerId ?? "") !== String(customerId)) return sum;
    if (record.status === "void" || record.status === "closed") return sum;
    return sum + amount(record.remaining ?? record.amount);
  }, 0);
}

export function summarizeCustomerCredits(records) {
  const summary = new Map();
  (Array.isArray(records) ? records : []).forEach(record => {
    if (!record || record.status === "void" || record.status === "closed") return;
    const customerId = String(record.customerId ?? "");
    if (!customerId) return;
    summary.set(customerId, (summary.get(customerId) || 0) + amount(record.remaining ?? record.amount));
  });
  return summary;
}

export function getUnassignedCreditBalance(records) {
  return (Array.isArray(records) ? records : []).reduce((sum, record) => {
    if (record?.customerId != null && String(record.customerId) !== "") return sum;
    if (record?.status === "void" || record?.status === "closed") return sum;
    return sum + amount(record?.remaining ?? record?.amount);
  }, 0);
}
const positive = value => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Number(number.toFixed(2)) : 0;
};

export function applyStoreCreditToInvoice({ credits, sales, creditId, saleId, customerId, amount, date = new Date().toISOString() }) {
  if (!Array.isArray(credits) || !Array.isArray(sales)) return { ok: false, error: "invalid_records" };
  const creditIndex = credits.findIndex(item => String(item.id) === String(creditId));
  const saleIndex = sales.findIndex(item => String(item.id) === String(saleId));
  if (creditIndex < 0 || saleIndex < 0) return { ok: false, error: "not_found" };
  const credit = credits[creditIndex];
  const sale = sales[saleIndex];
  if (credit.status === "void" || credit.status === "closed") return { ok: false, error: "credit_closed" };
  if (credit.customerId == null || String(credit.customerId) !== String(customerId) || String(sale.customerId ?? "") !== String(customerId)) return { ok: false, error: "customer_mismatch" };
  const availableCredit = positive(credit.remaining ?? credit.amount);
  const outstanding = positive(sale.remaining);
  const requested = positive(amount);
  const maxApply = Math.min(availableCredit, outstanding);
  if (!requested || requested > maxApply) return { ok: false, error: "invalid_amount", maxApply };
  const remainingCredit = Number((availableCredit - requested).toFixed(2));
  const remainingDue = Number((outstanding - requested).toFixed(2));
  const redemption = { id: "CRU-" + Date.now(), saleId: sale.id, amount: requested, date };
  const nextCredits = credits.map((item, index) => index === creditIndex ? {
    ...item, remaining: remainingCredit, status: remainingCredit <= 0 ? "closed" : "partially_used",
    redemptions: [...(Array.isArray(item.redemptions) ? item.redemptions : []), redemption]
  } : item);
  const nextSales = sales.map((item, index) => index === saleIndex ? {
    ...item, remaining: remainingDue,
    storeCreditApplied: Number((positive(item.storeCreditApplied) + requested).toFixed(2)),
    storeCreditHistory: [...(Array.isArray(item.storeCreditHistory) ? item.storeCreditHistory : []), { ...redemption, creditId: credit.id }]
  } : item);
  return { ok: true, credits: nextCredits, sales: nextSales, applied: requested, remainingCredit, remainingDue };
}
