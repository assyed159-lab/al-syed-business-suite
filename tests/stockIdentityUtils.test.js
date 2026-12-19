import test from "node:test";
import assert from "node:assert/strict";
import { resolveInventoryProductIndex, calculateStockDeductions } from "../src/stockIdentityUtils.js";

const products = [
  { id: "p-1", code: "A-1", quantity: 5 },
  { id: "p-2", code: "A-1", quantity: 8 },
  { id: "p-3", code: "B-1", quantity: 4 }
];

test("stable product ID resolves exact inventory row despite duplicate codes", () => {
  assert.deepEqual(resolveInventoryProductIndex(products, { productId: "p-2", code: "A-1" }), {
    ok: true, index: 1, error: ""
  });
});

test("legacy code resolves only when unique", () => {
  assert.equal(resolveInventoryProductIndex(products, { code: " B-1 " }).index, 2);
  assert.equal(resolveInventoryProductIndex(products, { code: "a-1" }).error, "duplicate");
});

test("missing identity is rejected instead of guessing", () => {
  assert.equal(resolveInventoryProductIndex(products, {}).error, "missing");
});

test("stock deductions combine multiple lines for same stable product", () => {
  const result = calculateStockDeductions(products, [
    { productId: "p-1", quantity: 1 },
    { productId: "p-1", quantity: 2 },
    { productId: "p-2", quantity: 1 }
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.deductions.get(0), 3);
  assert.equal(result.deductions.get(1), 1);
});

test("stock deductions reject ambiguous legacy item", () => {
  const result = calculateStockDeductions(products, [{ code: "A-1", quantity: 1 }]);
  assert.equal(result.ok, false);
  assert.equal(result.error, "duplicate");
});
