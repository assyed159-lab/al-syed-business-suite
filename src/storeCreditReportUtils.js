function amount(value) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function getStoreCreditApplications(sales = [], isInRange = () => true) {
  const applications = [];
  for (const sale of Array.isArray(sales) ? sales : []) {
    for (const entry of Array.isArray(sale.storeCreditHistory) ? sale.storeCreditHistory : []) {
      if (!isInRange(entry)) continue;
      applications.push({
        id: entry.id,
        saleId: entry.saleId || sale.id,
        customer: sale.customer || "Customer",
        amount: amount(entry.amount),
        date: entry.date,
        creditId: entry.creditId
      });
    }
  }
  return applications;
}

export function summarizeStoreCreditApplications(applications = []) {
  return (Array.isArray(applications) ? applications : []).reduce((sum, item) => sum + amount(item.amount), 0);
}
