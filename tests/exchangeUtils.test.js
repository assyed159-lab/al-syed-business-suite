import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateExchangeSettlement,
  getReplacementLine,
  calculateExchangeStock
} from "../src/exchangeUtils.js";

const products = [
  { id: "p1", name: "Returned ring", code: "R", quantity: 2, salePrice: 500, purchasePrice: 300 },
  { id: "p2", name: "Replacement chain", code: "C", quantity: 4, salePrice: 750, purchasePrice: 450 }
];

test("exchange settlement calculates extra payment and customer credit", () => {
  assert.equal(calculateExchangeSettlement(500, 750).customerPays, 250);
  assert.equal(calculateExchangeSettlement(800, 650).customerCredit, 150);
  assert.equal(calculateExchangeSettlement(500, 500).difference, 0);
});

test("replacement line snapshots current price and cost", () => {
  assert.deepEqual(getReplacementLine(products[1], 2), {
    ok: true,
    item: {
      productId: "p2", name: "Replacement chain", code: "C", barcode: "", sku: "",
      quantity: 2, price: 750, purchasePrice: 450, total: 1500, cost: 900, profit: 600
    }
  });
});

test("replacement line rejects invalid quantity and price", () => {
  assert.equal(getReplacementLine(products[1], 0).ok, false);
  assert.equal(getReplacementLine({ ...products[1], salePrice: 0 }, 1).ok, false);
});

test("exchange stock restocks returned item and deducts replacement item", () => {
  const result = calculateExchangeStock(
    products,
    [{ productId: "p1", quantity: 1, restock: true }],
    [{ productId: "p2", quantity: 2 }]
  );
  assert.equal(result.ok, true);
  assert.equal(result.products[0].quantity, 3);
  assert.equal(result.products[1].quantity, 2);
});

test("exchange stock validates combined same-product movement", () => {
  const result = calculateExchangeStock(
    products,
    [{ productId: "p1", quantity: 2, restock: true }],
    [{ productId: "p1", quantity: 3 }]
  );
  assert.equal(result.ok, true);
  assert.equal(result.products[0].quantity, 1);
});

test("exchange stock refuses insufficient stock and ambiguous legacy codes", () => {
  const low = calculateExchangeStock(products, [], [{ productId: "p2", quantity: 5 }]);
  assert.equal(low.ok, false);
  assert.equal(low.error, "insufficient_stock");
  const duplicate = calculateExchangeStock(
    [...products, { id: "p3", code: "R", quantity: 1 }],
    [{ code: "R", quantity: 1, restock: true }],
    []
  );
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.error, "duplicate");
});

test("damaged returned items are not restocked", () => {
  const result = calculateExchangeStock(
    products,
    [{ productId: "p1", quantity: 1, restock: false }],
    [{ productId: "p2", quantity: 1 }]
  );
  assert.equal(result.ok, true);
  assert.equal(result.products[0].quantity, 2);
  assert.equal(result.products[1].quantity, 3);
});


test("replacement lines and exchange stock preserve fractional jewelry quantities", () => {
  const line = getReplacementLine(products[1], "0.125");
  assert.equal(line.ok, true);
  assert.equal(line.item.quantity, 0.125);
  assert.equal(line.item.total, 93.75);
  assert.equal(line.item.cost, 56.25);

  const result = calculateExchangeStock(
    [{ ...products[0], quantity: 1 }, { ...products[1], quantity: 2 }],
    [{ productId: "p1", quantity: 0.375, restock: true }],
    [{ productId: "p2", quantity: 0.625 }]
  );
  assert.equal(result.ok, true);
  assert.equal(result.products[0].quantity, 1.375);
  assert.equal(result.products[1].quantity, 1.375);
});

test("exchange quantities reject precision beyond three decimal places", () => {
  assert.equal(getReplacementLine(products[1], "0.0001").ok, false);
  assert.equal(calculateExchangeStock(products, [], [{ productId: "p2", quantity: 0.0001 }]).error, "invalid_quantity");
});
