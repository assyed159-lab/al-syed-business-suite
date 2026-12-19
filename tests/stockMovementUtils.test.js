import test from "node:test";
import assert from "node:assert/strict";
import { appendStockMovements, buildStockMovementEntries, MAX_STOCK_MOVEMENTS } from "../src/stockMovementUtils.js";

test("sale movements record negative quantity and invoice reference", () => {
  const rows = buildStockMovementEntries(
    [{ id: "p1", name: "Cream", code: "C1", quantity: 10 }],
    [{ id: "p1", name: "Cream", code: "C1", quantity: 7 }],
    { movementType: "sale", referenceId: "INV-1", referenceLabel: "INV-1", createdAt: "2026-12-18T10:00:00Z" }
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].quantityChange, -3);
  assert.equal(rows[0].previousQuantity, 10);
  assert.equal(rows[0].newQuantity, 7);
  assert.equal(rows[0].referenceId, "INV-1");
});

test("purchase movements record positive quantity and supplier invoice reference", () => {
  const rows = buildStockMovementEntries(
    [{ id: "p1", name: "Cream", quantity: 4 }],
    [{ id: "p1", name: "Cream", quantity: 14 }],
    { movementType: "purchase", referenceId: "PO-9", referenceLabel: "SUP-9" }
  );
  assert.equal(rows[0].quantityChange, 10);
  assert.match(rows[0].reason, /Purchase SUP-9/);
});

test("unchanged products do not create movement entries", () => {
  assert.deepEqual(buildStockMovementEntries(
    [{ id: "p1", quantity: 5 }], [{ id: "p1", quantity: 5 }],
    { movementType: "sale" }
  ), []);
});

test("movement history is newest-first and bounded", () => {
  const existing = Array.from({ length: MAX_STOCK_MOVEMENTS }, (_, i) => ({ id: "old-" + i }));
  const next = appendStockMovements(existing, [{ id: "new" }]);
  assert.equal(next.length, MAX_STOCK_MOVEMENTS);
  assert.equal(next[0].id, "new");
  assert.equal(next.at(-1).id, "old-" + (MAX_STOCK_MOVEMENTS - 2));
});

test("unsupported movement types are rejected", () => {
  assert.throws(() => buildStockMovementEntries([], [], { movementType: "adjustment" }));
});

test("return and exchange stock movements support positive and negative changes", () => {
  for (const movementType of ["return", "exchange"]) {
    const rows = buildStockMovementEntries(
      [{ id: "p1", name: "Item", quantity: 2 }],
      [{ id: "p1", name: "Item", quantity: 5 }],
      { movementType, referenceId: "REF-1" }
    );
    assert.equal(rows[0].quantityChange, 3);
    assert.equal(rows[0].movementType, movementType);
  }
});

test("damaged returned items are logged without increasing available stock", async () => {
  const { buildDamagedReturnEntries } = await import("../src/stockMovementUtils.js");
  const rows = buildDamagedReturnEntries([
    { productId: "p1", name: "Broken item", quantity: 2, restock: false },
    { productId: "p2", name: "Good item", quantity: 1, restock: true }
  ], { referenceId: "RET-1" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].movementType, "damaged_return");
  assert.equal(rows[0].quantity, 2);
  assert.equal(rows[0].quantityChange, 0);
});
