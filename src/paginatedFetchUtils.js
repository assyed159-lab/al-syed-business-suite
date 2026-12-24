/**
 * Fetch every row from a paginated, append-only data set.
 * The caller should provide a stable ascending order so newly inserted rows
 * append after existing rows while offset-based pages are being read.
 */
export async function fetchAllPages(fetchPage, { pageSize = 1000 } = {}) {
  if (typeof fetchPage !== "function") throw new TypeError("fetchPage must be a function");
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new RangeError("pageSize must be a positive integer");

  const rows = [];
  let offset = 0;
  while (true) {
    const page = await fetchPage({ offset, limit: pageSize });
    if (!Array.isArray(page)) throw new TypeError("Paginated data source must return an array");
    for (const row of page) rows.push(row);
    if (page.length < pageSize) return rows;
    offset += page.length;
  }
}
