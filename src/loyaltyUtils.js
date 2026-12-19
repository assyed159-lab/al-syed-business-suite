export function calculateLoyaltyPoints(total, customerId) {
  if (customerId == null || String(customerId).trim() === "") return 0;
  const value = Number(total);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value / 100);
}
