import test from "node:test";
import assert from "node:assert/strict";
import { getVisibleStockMovements, STOCK_MOVEMENT_PAGE_SIZE } from "../src/stockMovementHistoryUtils.js";

test("stock movement history shows a bounded first page and can reveal older records", () => {
  const movements = Array.from({ length: 475 }, (_, id) => ({ id }));
  assert.equal(STOCK_MOVEMENT_PAGE_SIZE, 200);
  assert.equal(getVisibleStockMovements(movements).length, 200);
  assert.equal(getVisibleStockMovements(movements, 400).length, 400);
  assert.equal(getVisibleStockMovements(movements, 600).length, 475);
  assert.equal(getVisibleStockMovements(movements, 600)[474].id, 474);
});

test("stock movement history safely handles empty and invalid inputs", () => {
  assert.deepEqual(getVisibleStockMovements(null), []);
  assert.deepEqual(getVisibleStockMovements([1, 2, 3], -1), []);
  assert.deepEqual(getVisibleStockMovements([1, 2, 3], 0), []);
  assert.deepEqual(getVisibleStockMovements([1, 2, 3], 2.9), [1, 2]);
});
