import test from "node:test";
import assert from "node:assert/strict";
import { prepareExchange } from "../src/exchangeTransactionUtils.js";

const sale = {
  id: "INV-1", customer: "Test", total: 1500, cost: 900, profit: 600,
  received: 500, remaining: 1000,
  items: [{ productId: "p1", name: "Ring", code: "R", quantity: 2, returnedQuantity: 0, total: 1500, cost: 900, profit: 600 }]
};
const products = [
  { id: "p1", code: "R", quantity: 0 },
  { id: "p2", code: "C", quantity: 5 }
];

test("exchange offsets return value against old due before creating a new due", () => {
  const result = prepareExchange({
    sale, products,
    returnedItems: [{ lineIndex: 0, productId: "p1", code: "R", quantity: 1, amount: 750, cost: 450, profit: 300, restock: true }],
    replacementItems: [{ productId: "p2", code: "C", quantity: 1, total: 600, cost: 350, profit: 250 }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.customerPays, 0);
  assert.equal(result.customerCredit, 0);
  assert.equal(result.newDue, 850);
  assert.equal(result.updatedSale.total, 1350);
  assert.equal(result.updatedSale.received, 500);
  assert.equal(result.products[0].quantity, 1);
  assert.equal(result.products[1].quantity, 4);
});

test("exchange with replacement more expensive records payment and adjusts due", () => {
  const result = prepareExchange({
    sale: { ...sale, remaining: 0, received: 1500 },
    products,
    returnedItems: [{ lineIndex: 0, productId: "p1", code: "R", quantity: 1, amount: 750, cost: 450, profit: 300, restock: true }],
    replacementItems: [{ productId: "p2", code: "C", quantity: 1, total: 900, cost: 350, profit: 550 }],
    paymentReceived: 150
  });
  assert.equal(result.ok, true);
  assert.equal(result.customerPays, 150);
  assert.equal(result.newDue, 0);
  assert.equal(result.updatedSale.total, 1650);
  assert.equal(result.updatedSale.received, 1650);
});

test("exchange with cheaper replacement preserves excess as customer credit", () => {
  const result = prepareExchange({
    sale: { ...sale, remaining: 0, received: 1500 },
    products,
    returnedItems: [{ lineIndex: 0, productId: "p1", code: "R", quantity: 2, amount: 1500, cost: 900, profit: 600, restock: true }],
    replacementItems: [{ productId: "p2", code: "C", quantity: 1, total: 600, cost: 350, profit: 250 }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.customerCredit, 900);
  assert.equal(result.updatedSale.total, 600);
  assert.equal(result.updatedSale.received, 1500);
});

test("exchange rejects missing replacement, invalid payment, and insufficient replacement stock", () => {
  const returnedItems = [{ lineIndex: 0, productId: "p1", code: "R", quantity: 1, amount: 750, cost: 450, profit: 300, restock: true }];
  assert.equal(prepareExchange({ sale, products, returnedItems, replacementItems: [] }).error, "replacement_required");
  assert.equal(prepareExchange({ sale: { ...sale, remaining: 0 }, products, returnedItems, replacementItems: [{ productId: "p2", total: 900, cost: 350, quantity: 1 }], paymentReceived: 200 }).error, "invalid_payment");
  assert.equal(prepareExchange({ sale, products: [{ ...products[0] }, { ...products[1], quantity: 0 }], returnedItems, replacementItems: [{ productId: "p2", total: 900, cost: 350, quantity: 1 }] }).error, "insufficient_stock");
});

test("old invoice due is settled first and only remaining replacement difference is collected", () => {
  const result = prepareExchange({
    sale, products,
    returnedItems: [{ lineIndex: 0, productId: "p1", code: "R", quantity: 2, amount: 1500, cost: 900, profit: 600, restock: true }],
    replacementItems: [{ productId: "p2", code: "C", quantity: 1, total: 2000, cost: 350, profit: 1650 }],
    paymentReceived: 500,
    paymentMethod: "JazzCash"
  });
  assert.equal(result.ok, true);
  assert.equal(result.customerPays, 500);
  assert.equal(result.newDue, 1000);
  assert.equal(result.updatedSale.paymentHistory.at(-1).method, "JazzCash");
});


test("exchange rejects a return quantity beyond the original invoice balance", () => {
  const result = prepareExchange({
    sale, products,
    returnedItems: [{ lineIndex: 0, productId: "p1", code: "R", quantity: 3, amount: 2250, cost: 1350, profit: 900, restock: true }],
    replacementItems: [{ productId: "p2", code: "C", quantity: 1, total: 600, cost: 350, profit: 250 }]
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "return_quantity_exceeded");
});

test("exchange rejects a return value that does not match the original invoice line", () => {
  const result = prepareExchange({
    sale, products,
    returnedItems: [{ lineIndex: 0, productId: "p1", code: "R", quantity: 1, amount: 9999, cost: 450, profit: 9549, restock: true }],
    replacementItems: [{ productId: "p2", code: "C", quantity: 1, total: 600, cost: 350, profit: 250 }]
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "invalid_return_amount");
});

test("exchange rejects invalid invoice line references and product mismatches", () => {
  const replacementItems = [{ productId: "p2", code: "C", quantity: 1, total: 600, cost: 350, profit: 250 }];
  const invalidLine = prepareExchange({
    sale, products,
    returnedItems: [{ lineIndex: 9, quantity: 1, amount: 750, cost: 450, profit: 300 }],
    replacementItems
  });
  assert.equal(invalidLine.error, "invalid_return_line");
  const mismatch = prepareExchange({
    sale, products,
    returnedItems: [{ lineIndex: 0, productId: "wrong-product", quantity: 1, amount: 750, cost: 450, profit: 300 }],
    replacementItems
  });
  assert.equal(mismatch.error, "return_product_mismatch");
});


test("exchange transaction supports fractional jewelry return and replacement quantities", () => {
  const result = prepareExchange({
    sale,
    products: [{ ...products[0], quantity: 0 }, { ...products[1], quantity: 2 }],
    returnedItems: [{ lineIndex: 0, productId: "p1", code: "R", quantity: 0.5, amount: 375, cost: 225, profit: 150, restock: true }],
    replacementItems: [{ productId: "p2", code: "C", quantity: 0.25, total: 187.5, cost: 112.5, profit: 75 }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.products[0].quantity, 0.5);
  assert.equal(result.products[1].quantity, 1.75);
  assert.equal(result.updatedSale.items[0].returnedQuantity, 0.5);
  assert.equal(result.updatedSale.total, 1312.5);
  assert.equal(result.newDue, 812.5);
});

test("exchange transaction rejects quantity precision beyond three decimals", () => {
  const result = prepareExchange({
    sale, products,
    returnedItems: [{ lineIndex: 0, productId: "p1", code: "R", quantity: 0.0001, amount: 0.15, cost: 0.09, profit: 0.06, restock: true }],
    replacementItems: [{ productId: "p2", code: "C", quantity: 1, total: 600, cost: 350, profit: 250 }]
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "invalid_return_quantity");
});
