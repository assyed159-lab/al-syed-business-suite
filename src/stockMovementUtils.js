export const STOCK_MOVEMENTS_KEY = "stock_movements";
export const MAX_STOCK_MOVEMENTS = 1000;

export function buildStockMovementEntries(previousProducts, updatedProducts, {
  movementType,
  referenceId = "",
  referenceLabel = "",
  createdAt = new Date().toISOString()
} = {}) {
  if (!["sale", "purchase"].includes(movementType)) {
    throw new Error("Unsupported stock movement type.");
  }
  const previous = Array.isArray(previousProducts) ? previousProducts : [];
  const updated = Array.isArray(updatedProducts) ? updatedProducts : [];
  const movements = [];

  previous.forEach((product, index) => {
    const next = updated[index];
    if (!next) return;
    const before = Number(product.quantity ?? product.stock ?? product.qty ?? 0);
    const after = Number(next.quantity ?? next.stock ?? next.qty ?? 0);
    if (!Number.isFinite(before) || !Number.isFinite(after) || before === after) return;

    movements.push({
      id: `stock-${movementType}-${referenceId || createdAt}-${index}`,
      productId: product.id ?? next.id ?? "",
      productName: product.name || next.name || "Unnamed product",
      productCode: product.code || product.barcode || product.sku || "",
      movementType,
      quantityChange: after - before,
      previousQuantity: before,
      newQuantity: after,
      reason: movementType === "sale" ? `Sale ${referenceLabel || referenceId}` : `Purchase ${referenceLabel || referenceId}`,
      referenceId: String(referenceId || ""),
      referenceLabel: String(referenceLabel || ""),
      createdAt
    });
  });

  return movements;
}

export function appendStockMovements(existing, additions) {
  const current = Array.isArray(existing) ? existing : [];
  const next = Array.isArray(additions) ? additions : [];
  return [...next, ...current].slice(0, MAX_STOCK_MOVEMENTS);
}
