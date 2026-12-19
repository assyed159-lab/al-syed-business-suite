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
