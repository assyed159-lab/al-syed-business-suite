import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseInventoryQuantity } from "./inventoryQuantityUtils.js";

test("accepts whole and fractional stock quantities up to three decimal places", () => {
  assert.equal(parseInventoryQuantity("0"), 0);
  assert.equal(parseInventoryQuantity("12"), 12);
  assert.equal(parseInventoryQuantity("1.5"), 1.5);
  assert.equal(parseInventoryQuantity(".125"), 0.125);
  assert.equal(parseInventoryQuantity("2.375"), 2.375);
  assert.equal(parseInventoryQuantity("4.000"), 4);
});

test("rejects blank, negative, malformed and over-precision stock quantities", () => {
  for (const value of ["", " ", "-1", "-0.5", "1.2345", "1.2.3", "abc", "Infinity", "1e2"]) {
    assert.equal(parseInventoryQuantity(value), null, String(value));
  }
});

test("trims input and normalizes supported precision", () => {
  assert.equal(parseInventoryQuantity("  3.250  "), 3.25);
  assert.equal(parseInventoryQuantity("0.001"), 0.001);
});

test("Inventory and Purchases expose three-decimal quantity inputs", () => {
  const inventory = readFileSync(new URL("./Inventory.jsx", import.meta.url), "utf8");
  const purchases = readFileSync(new URL("./Purchases.jsx", import.meta.url), "utf8");
  assert.match(inventory, /step="0\.001" value=\{form\.quantity\}/);
  assert.match(purchases, /step="0\.001" value=\{qty\}/);
  assert.match(purchases, /parseInventoryQuantity\(qty\)/);
});
