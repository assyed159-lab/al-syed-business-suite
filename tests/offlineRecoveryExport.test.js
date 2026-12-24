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
  assert.equal(result.version, 1);
  assert.equal(result.businessId, scope.businessId);
  assert.equal(result.branchId, scope.branchId);
  assert.equal(result.exportedAt, "2026-12-24T04:00:00.000Z");
  assert.equal(result.sales.length, 1);
  assert.equal(result.sales[0].sale.customerPhone, "03000000000");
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

test("refuses empty, invalid, synced, and out-of-scope recovery exports", () => {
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
