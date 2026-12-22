import test from "node:test";
import assert from "node:assert/strict";
import { makeLegacyRecoveryBackup } from "../src/backupUtils.js";
import { analyzeLegacyRecoveryArchive } from "../src/legacyRecoveryAnalysis.js";

const product = (overrides = {}) => ({
  id: "legacy-product-1",
  name: "Body Lotion",
  code: "690000001",
  category: "Cosmetics",
  purchase: 100,
  sale: 150,
  quantity: 8,
  ...overrides
});

const customer = (overrides = {}) => ({
  id: "legacy-customer-1",
  name: "Customer One",
  phone: "03001234567",
  membership: "Gold",
  ...overrides
});

const sale = (overrides = {}) => ({
  id: "INV-1001",
  customerId: "legacy-customer-1",
  date: "2026-12-01T10:00:00.000Z",
  subtotal: 150,
  discount: 0,
  total: 150,
  cost: 100,
  profit: 50,
  received: 200,
  remaining: 0,
  change: 50,
  items: [{
    name: "Body Lotion",
    code: "690000001",
    price: 150,
    purchasePrice: 100,
    quantity: 1,
    discount: 0,
    total: 150,
    cost: 100,
    profit: 50
  }],
  ...overrides
});

function archive(data) {
  return makeLegacyRecoveryBackup(
    Object.fromEntries(Object.entries(data).map(([key, value]) => [`alsyed_suite_${key}`, JSON.stringify(value)]))
  );
}

test("legacy archive analysis validates known product, customer and sale relationships", () => {
  const result = analyzeLegacyRecoveryArchive(archive({
    products: [product()],
    customers: [customer()],
    sales: [sale()]
  }));

  assert.equal(result.supportedSections, 3);
  assert.equal(result.unmappedSections, 0);
  assert.equal(result.blockingIssues, 0);
  assert.equal(result.reviewWarnings, 0);
  assert.equal(result.canProceedToOwnerReview, true);
});

test("legacy archive analysis blocks duplicate product codes and unmatched sale products", () => {
  const result = analyzeLegacyRecoveryArchive(archive({
    products: [product(), product({ id: "legacy-product-2" })],
    sales: [sale({ items: [sale().items[0], { ...sale().items[0], code: "UNKNOWN" }] })]
  }));

  assert.ok(result.blockingIssues >= 2);
  assert.ok(result.issues.some(issue => issue.code === "duplicate_product_code"));
  assert.ok(result.issues.some(issue => issue.code === "sale_product_unmatched"));
  assert.equal(result.canProceedToOwnerReview, false);
});

test("legacy archive analysis flags unknown sections instead of guessing their meaning", () => {
  const result = analyzeLegacyRecoveryArchive(archive({
    products: [product()],
    historical_settings: [{ enabled: true }]
  }));

  assert.equal(result.unmappedSections, 1);
  assert.ok(result.issues.some(issue => issue.code === "unmapped_section"));
  assert.equal(result.canProceedToOwnerReview, false);
});

test("legacy archive analysis reports malformed records and invalid section shapes", () => {
  const value = makeLegacyRecoveryBackup({
    "alsyed_suite_products": JSON.stringify({ not: "an array" }),
    "alsyed_suite_customers": JSON.stringify([null, { id: "c2" }])
  });
  const result = analyzeLegacyRecoveryArchive(value);

  assert.equal(result.invalidSections, 1);
  assert.ok(result.issues.some(issue => issue.code === "expected_array"));
  assert.ok(result.issues.some(issue => issue.code === "invalid_customer"));
  assert.equal(result.canProceedToOwnerReview, false);
});

test("negative historical profit is allowed because a genuine sale can be a loss", () => {
  const result = analyzeLegacyRecoveryArchive(archive({
    products: [product()],
    sales: [sale({ profit: -10, items: [{ ...sale().items[0], profit: -10 }] })]
  }));

  assert.equal(result.blockingIssues, 0);
  assert.equal(result.canProceedToOwnerReview, true);
});

test("legacy archive analysis blocks duplicate customer phones even when formatting differs", () => {
  const result = analyzeLegacyRecoveryArchive(archive({
    customers: [
      customer({ id: "customer-a", phone: "0300-1234567" }),
      customer({ id: "customer-b", phone: "+92 300 1234567" })
    ]
  }));

  assert.ok(result.issues.some(issue => issue.code === "duplicate_customer_phone"));
  assert.equal(result.canProceedToOwnerReview, false);
});

test("legacy archive analysis ignores blank customer phones when checking duplicates", () => {
  const result = analyzeLegacyRecoveryArchive(archive({
    customers: [
      customer({ id: "customer-a", phone: "" }),
      customer({ id: "customer-b", phone: "" })
    ]
  }));

  assert.equal(result.issues.some(issue => issue.code === "duplicate_customer_phone"), false);
});
