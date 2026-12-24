export const REPORT_HISTORY_PAGE_SIZE = 100;

export function getReportHistoryPage(rows, page = 1, pageSize = REPORT_HISTORY_PAGE_SIZE) {
  const records = Array.isArray(rows) ? rows : [];
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const safePageSize = Math.max(1, Math.floor(Number(pageSize) || REPORT_HISTORY_PAGE_SIZE));
  const visibleCount = Math.min(records.length, safePage * safePageSize);

  return {
    rows: records.slice(0, visibleCount),
    visibleCount,
    totalCount: records.length,
    hasMore: visibleCount < records.length
  };
}
