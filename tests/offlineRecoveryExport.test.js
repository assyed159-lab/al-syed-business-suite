import test from "node:test";
import assert from "node:assert/strict";
import { createOfflineRecoveryExport } from "../src/offlineRecoveryExport.js";

const scope = {
  businessId: "business-1",
  branchId: "branch-1",
  userId: "user-1"
};
const sale = {
  id: "offline-sale-1",
  schemaVersion: 1,
  ...scope,
  createdAt: "2026-12-24T03:00:00.000Z",
  status: "pending",
  attempts: 2,
  lastError: "temporary network issue",
  access_token: "must-not-be-exported",
  sale: {
    customerId: "customer-1",
    customerName: "Test Customer",
    customerPhone: "03000000000",
    customerAddress: "Shop 12, Main Market",
    items: [{ productId: "product-1", quantity: 2, unitPrice: 100 }],
    subtotal: 200,
    discount: 10,
    total: 190,
    received: 200,
    paymentMethod: "cash"
  }
};

test("exports scoped pending sales in a versioned recovery file without session secrets", () => {
  const json = createOfflineRecoveryExport({
    ...scope,
    sales: [sale],
    exportedAt: "2026-12-24T04:00:00.000Z"
  });
  const result = JSON.parse(json);
  assert.equal(result.format, "al-syed-offline-pos-recovery");
  assert.equal(result.version, 2);
  assert.equal(result.businessId, scope.businessId);
  assert.equal(result.branchId, scope.branchId);
  assert.equal(result.exportedAt, "2026-12-24T04:00:00.000Z");
  assert.equal(result.sales.length, 1);
  assert.equal(result.sales[0].sale.customerPhone, "03000000000");
  assert.equal(result.sales[0].sale.customerAddress, "Shop 12, Main Market");
  assert.equal(result.sales[0].sale.items[0].quantity, 2);
  assert.equal(result.sales[0].status, "pending");
  assert.equal(json.includes("access_token"), false);
  assert.equal(json.includes("must-not-be-exported"), false);
  assert.equal(json.includes("user-1"), false);
});

test("accepts a valid partial-total sale under the offline sale envelope rules", () => {
  const json = createOfflineRecoveryExport({
    ...scope,
    sales: [{
      ...sale,
      sale: { ...sale.sale, total: 180, discount: 10, received: 100 }
    }]
  });
  assert.equal(JSON.parse(json).sales[0].sale.total, 180);
});

test("preserves unknown non-synced statuses for forward-compatible recovery", () => {
  const json = createOfflineRecoveryExport({
    ...scope,
    sales: [{ ...sale, status: "review_required" }]
  });
  assert.equal(JSON.parse(json).sales[0].status, "review_required");
});

test("rejects empty, invalid, synced, and out-of-scope recovery exports", () => {
  assert.throws(() => createOfflineRecoveryExport({ ...scope, sales: [] }));
  assert.throws(() => createOfflineRecoveryExport({ businessId: scope.businessId, branchId: scope.branchId, sales: [sale] }));
  assert.throws(() => createOfflineRecoveryExport({ ...scope, sales: [{ ...sale, status: "synced" }] }));
  assert.throws(() => createOfflineRecoveryExport({ ...scope, sales: [{ ...sale, branchId: "branch-2" }] }));
  assert.throws(() => createOfflineRecoveryExport({ ...scope, sales: [{ ...sale, sale: null }] }));
  assert.throws(() => createOfflineRecoveryExport({
    ...scope,
    sales: [{ ...sale, sale: { ...sale.sale, total: 999 } }]
  }));
  assert.throws(() => createOfflineRecoveryExport({
    ...scope,
    sales: [{ ...sale, sale: { ...sale.sale, items: [{ productId: "", quantity: 0, unitPrice: -1 }] } }]
  }));
  assert.throws(() => createOfflineRecoveryExport({
    ...scope,
    sales: [{ ...sale, sale: { ...sale.sale, subtotal: 201 } }]
  }));
});

test("rejects empty carts, invalid timestamps, metadata, and unsupported payment methods", () => {
  const invalidSales = [
    { ...sale, sale: { ...sale.sale, items: [] } },
    { ...sale, createdAt: "not-a-date" },
    { ...sale, schemaVersion: 1.5 },
    { ...sale, schemaVersion: 3 },
    { ...sale, attempts: -1 },
    { ...sale, attempts: 1.25 },
    { ...sale, sale: { ...sale.sale, paymentMethod: "crypto" } }
  ];
  for (const invalidSale of invalidSales) {
    assert.throws(() => createOfflineRecoveryExport({ ...scope, sales: [invalidSale] }));
  }
});

test("recovery export preserves bank and normalizes Bank Transfer payment methods", () => {
  for (const paymentMethod of ["bank", "Bank Transfer", "  BANK TRANSFER  "]) {
    const json = createOfflineRecoveryExport({
      ...scope,
      sales: [{ ...sale, sale: { ...sale.sale, paymentMethod } }]
    });
    assert.equal(JSON.parse(json).sales[0].sale.paymentMethod, "bank");
  }
});

test("accepts supported payment methods and fractional jewelry quantities", () => {
  const json = createOfflineRecoveryExport({
    ...scope,
    sales: [{
      ...sale,
      sale: {
        ...sale.sale,
        items: [{ productId: "gold-1", quantity: 1.25, unitPrice: 160 }],
        subtotal: 200,
        discount: 0,
        total: 200,
        paymentMethod: "jazzcash"
      }
    }]
  });
  const result = JSON.parse(json);
  assert.equal(result.sales[0].sale.items[0].quantity, 1.25);
  assert.equal(result.sales[0].sale.paymentMethod, "jazzcash");
});


test("exports version-two tax and split-tender details without losing the original quote", () => {
  const versionTwoSale = {
    ...sale,
    schemaVersion: 2,
    sale: {
      ...sale.sale,
      subtotal: 200,
      discount: 0,
      total: 210,
      received: 210,
      paymentMethod: "other",
      taxableBase: 200,
      taxAmount: 10,
      taxSettings: { enabled: true, rate: 5, label: "GST", mode: "exclusive" },
      paymentAllocations: [
        { method: "cash", amount: 100 },
        { method: "easypaisa", amount: 110 }
      ],
      cashReceived: 105
    }
  };
  const result = JSON.parse(createOfflineRecoveryExport({
    ...scope,
    sales: [versionTwoSale]
  }));
  assert.equal(result.sales[0].schemaVersion, 2);
  assert.equal(result.sales[0].sale.taxAmount, 10);
  assert.deepEqual(result.sales[0].sale.taxSettings, versionTwoSale.sale.taxSettings);
  assert.deepEqual(result.sales[0].sale.paymentAllocations, versionTwoSale.sale.paymentAllocations);
  assert.equal(result.sales[0].sale.cashReceived, 105);
});

test("rejects version-two recovery files when tax quote or tender allocations are inconsistent", () => {
  const versionTwoSale = {
    ...sale,
    schemaVersion: 2,
    sale: {
      ...sale.sale,
      subtotal: 200,
      discount: 0,
      total: 210,
      received: 210,
      paymentMethod: "other",
      taxableBase: 200,
      taxAmount: 10,
      taxSettings: { enabled: true, rate: 5, label: "GST", mode: "exclusive" },
      paymentAllocations: [
        { method: "cash", amount: 100 },
        { method: "easypaisa", amount: 110 }
      ],
      cashReceived: 100
    }
  };
  assert.throws(() => createOfflineRecoveryExport({
    ...scope,
    sales: [{ ...versionTwoSale, sale: { ...versionTwoSale.sale, taxAmount: 9 } }]
  }), /tax total/i);
  assert.throws(() => createOfflineRecoveryExport({
    ...scope,
    sales: [{ ...versionTwoSale, sale: { ...versionTwoSale.sale, received: 200 } }]
  }), /payment allocations/i);
  assert.throws(() => createOfflineRecoveryExport({
    ...scope,
    sales: [{ ...versionTwoSale, sale: { ...versionTwoSale.sale, cashReceived: 0 } }]
  }), /cash received/i);
});
