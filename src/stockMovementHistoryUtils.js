export const STOCK_MOVEMENT_PAGE_SIZE = 200;

export function getVisibleStockMovements(rows, visibleCount = STOCK_MOVEMENT_PAGE_SIZE) {
  const records = Array.isArray(rows) ? rows : [];
  const numericCount = Number(visibleCount);
  const requestedCount = Number.isFinite(numericCount)
    ? Math.floor(numericCount)
    : STOCK_MOVEMENT_PAGE_SIZE;
  return records.slice(0, Math.max(0, requestedCount));
}
