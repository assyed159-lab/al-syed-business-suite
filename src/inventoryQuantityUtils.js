/**
 * Parse a stock quantity supported by the database's three-decimal precision.
 * Returns null for blank, negative, non-numeric, or over-precision values.
 */
export function parseInventoryQuantity(value) {
  const input = String(value ?? "").trim();
  if (!input || !/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(input)) return null;
  const quantity = Number(input);
  if (!Number.isFinite(quantity) || quantity < 0) return null;
  return Number(quantity.toFixed(3));
}
