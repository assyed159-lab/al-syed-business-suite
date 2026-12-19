export const STOCK_MOVEMENTS_KEY = "stock_movements";
export const MAX_STOCK_MOVEMENTS = 1000;

export function buildStockMovementEntries(previousProducts, updatedProducts, {
  movementType,
  referenceId = "",
  referenceLabel = "",
  createdAt = new Date().toISOString()
} = {}) {
  if (!["sale", "purchase", "return", "exchange"].includes(movementType)) {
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
      reason: `${movementType === "sale" ? "Sale" : movementType === "purchase" ? "Purchase" : movementType === "return" ? "Return" : "Exchange"} ${referenceLabel || referenceId}`,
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

export function buildDamagedReturnEntries(returnedItems, {
  referenceId = "",
  referenceLabel = "",
  createdAt = new Date().toISOString()
} = {}) {
  return (Array.isArray(returnedItems) ? returnedItems : [])
    .filter(item => item && item.restock === false && Number(item.quantity || 0) > 0)
    .map((item, index) => ({
      id: `stock-damaged-return-${referenceId || createdAt}-${index}`,
      productId: item.productId || "",
      productName: item.name || "Unnamed product",
      productCode: item.code || "",
      movementType: "damaged_return",
      quantityChange: 0,
      quantity: Number(item.quantity),
      previousQuantity: null,
      newQuantity: null,
      disposition: "not_restocked",
      reason: `Damaged/unsellable return ${referenceLabel || referenceId}`,
      referenceId: String(referenceId || ""),
      referenceLabel: String(referenceLabel || ""),
      createdAt
    }));
}
