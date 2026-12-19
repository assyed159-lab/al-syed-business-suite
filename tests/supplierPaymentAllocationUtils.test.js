import test from "node:test";
import assert from "node:assert/strict";
import { validateSupplierPaymentAllocations } from "../src/supplierPaymentAllocationUtils.js";

const purchases = [
  { id: "p1", supplierId: "s1", branchId: "b1", remaining: 1000 },
  { id: "p2", supplierId: "s1", branchId: "b1", remaining: 500 },
  { id: "p3", supplierId: "s2", branchId: "b1", remaining: 900 }
];

test("allocates one payment across multiple invoices exactly", () => {
  const result = validateSupplierPaymentAllocations({
    paymentAmount: 1200, supplierId: "s1", branchId: "b1", purchases,
    allocations: [{ purchaseId: "p1", amount: 900 }, { purchaseId: "p2", amount: 300 }]
  });
  assert.equal(result.valid, true);
  assert.equal(result.totalAllocated, 1200);
});

test("rejects allocation that does not equal payment amount", () => {
  const result = validateSupplierPaymentAllocations({
    paymentAmount: 1000, supplierId: "s1", branchId: "b1", purchases,
    allocations: [{ purchaseId: "p1", amount: 900 }]
  });
  assert.equal(result.valid, false);
});

test("rejects cross-supplier and cross-branch invoices", () => {
  for (const purchaseId of ["p3", "missing"]) {
    const result = validateSupplierPaymentAllocations({
      paymentAmount: 100, supplierId: "s1", branchId: "b1", purchases,
      allocations: [{ purchaseId, amount: 100 }]
    });
    assert.equal(result.valid, false);
  }
});

test("rejects duplicate purchase rows and over-allocation", () => {
  const duplicate = validateSupplierPaymentAllocations({
    paymentAmount: 200, supplierId: "s1", branchId: "b1", purchases,
    allocations: [{ purchaseId: "p1", amount: 100 }, { purchaseId: "p1", amount: 100 }]
  });
  assert.equal(duplicate.valid, false);

  const excessive = validateSupplierPaymentAllocations({
    paymentAmount: 1100, supplierId: "s1", branchId: "b1", purchases,
    allocations: [{ purchaseId: "p1", amount: 1100 }]
  });
  assert.equal(excessive.valid, false);
});

test("uses integer cents for exact currency comparisons", () => {
  const result = validateSupplierPaymentAllocations({
    paymentAmount: 10.1, supplierId: "s1", branchId: "b1", purchases: [
      { id: "p1", supplierId: "s1", branchId: "b1", remaining: 10.1 }
    ], allocations: [{ purchaseId: "p1", amount: 10.1 }]
  });
  assert.equal(result.valid, true);
});
