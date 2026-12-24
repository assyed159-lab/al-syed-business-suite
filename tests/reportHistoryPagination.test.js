import test from "node:test";
import assert from "node:assert/strict";
import { getReportHistoryPage, REPORT_HISTORY_PAGE_SIZE } from "../src/reportHistoryPagination.js";

test("report ledger history starts with a bounded first page", () => {
  const rows = Array.from({ length: 245 }, (_, id) => ({ id }));
  const page = getReportHistoryPage(rows);
  assert.equal(REPORT_HISTORY_PAGE_SIZE, 100);
  assert.equal(page.rows.length, 100);
  assert.equal(page.visibleCount, 100);
  assert.equal(page.totalCount, 245);
  assert.equal(page.hasMore, true);
});

test("report ledger history exposes every record over successive pages", () => {
  const rows = Array.from({ length: 245 }, (_, id) => ({ id }));
  const first = getReportHistoryPage(rows, 1);
  const second = getReportHistoryPage(rows, 2);
  const third = getReportHistoryPage(rows, 3);
  assert.equal(first.rows.length, 100);
  assert.equal(second.rows.length, 200);
  assert.equal(third.rows.length, 245);
  assert.equal(third.rows[244].id, 244);
  assert.equal(third.hasMore, false);
});

test("report history pagination handles empty, invalid and custom page inputs", () => {
  assert.deepEqual(getReportHistoryPage(null), {
    rows: [], visibleCount: 0, totalCount: 0, hasMore: false
  });
  const rows = [1, 2, 3, 4, 5];
  assert.deepEqual(getReportHistoryPage(rows, -2, 2).rows, [1, 2]);
  assert.deepEqual(getReportHistoryPage(rows, 99, 2), {
    rows, visibleCount: 5, totalCount: 5, hasMore: false
  });
});
