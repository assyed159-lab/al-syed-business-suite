function validAmount(value) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function calculateCurrentCustomerOutstanding(sales = []) {
  const total = (Array.isArray(sales) ? sales : []).reduce(
    (sum, sale) => sum + validAmount(sale?.remaining),
    0
  );
  return Number(total.toFixed(2));
}
