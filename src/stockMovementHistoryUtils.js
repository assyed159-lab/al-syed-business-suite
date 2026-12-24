export const STOCK_MOVEMENT_PAGE_SIZE = 200;

export function getVisibleStockMovements(rows, visibleCount = STOCK_MOVEMENT_PAGE_SIZE) {
  const records = Array.isArray(rows) ? rows : [];
  const requestedCount = Math.floor(Number(visibleCount) || STOCK_MOVEMENT_PAGE_SIZE);
  const safeCount = Math.max(0, requestedCount);
  return records.slice(0, safeCount);
}
