export function parsePosQuantity(value) {
  if (value === "" || value === null || value === undefined) return null;
  const quantity = Number(value);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 999999) return null;
  const scaled = quantity * 1000;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-7) return null;
  return Math.round(scaled) / 1000;
}

export function normalizePosPaymentMethod(value) {
  const method = String(value || "").trim().toLowerCase();
  if (method === "cash") return "cash";
  if (method === "jazzcash") return "jazzcash";
  if (method === "easypaisa") return "easypaisa";
  if (method === "bank" || method === "bank transfer") return "bank";
  if (method === "card") return "card";
  return "other";
}
