import test from "node:test";
import assert from "node:assert/strict";
import { calculateLoyaltyPoints } from "../src/loyaltyUtils.js";
import {
  allocatePosLineTaxForReturn,
  allocatePosTaxToLines,
  calculatePosTaxTotals,
  calculateSplitTender
} from "../src/posTaxSplitTenderUtils.js";

const sumMoneyInCents = values => values.reduce(
  (sum, value) => sum + Math.round(value * 100),
  0
);

test("disabled tax leaves the discounted checkout total unchanged", () => {
  assert.deepEqual(calculatePosTaxTotals({
    subtotal: 1500, discount: 100, enabled: false, rate: 18
  }), {
    subtotal: 1500, discount: 100, discountedAmount: 1400,
    taxableBase: 1400, taxRate: 0, taxLabel: "Tax",
    taxMode: "exclusive", taxAmount: 0, total: 1400
  });
});

test("exclusive tax is calculated after discount", () => {
  const result = calculatePosTaxTotals({
    subtotal: 2000, discount: 200, enabled: true, rate: 10, label: "GST"
  });
  assert.equal(result.taxableBase, 1800);
  assert.equal(result.taxAmount, 180);
  assert.equal(result.total, 1980);
});

test("inclusive tax is extracted from the discounted amount", () => {
  const result = calculatePosTaxTotals({
    subtotal: 1180, enabled: true, rate: 18, mode: "inclusive"
  });
  assert.equal(result.taxableBase, 1000);
  assert.equal(result.taxAmount, 180);
  assert.equal(result.total, 1180);
});

test("POS loyalty estimates use eligible pre-tax value for inclusive and exclusive tax", () => {
  const inclusive = calculatePosTaxTotals({
    subtotal: 1180, enabled: true, rate: 18, mode: "inclusive"
  });
  const exclusive = calculatePosTaxTotals({
    subtotal: 1000, enabled: true, rate: 18, mode: "exclusive"
  });
  assert.equal(calculateLoyaltyPoints(inclusive.taxableBase, "CUS-1"), 10);
  assert.equal(calculateLoyaltyPoints(exclusive.taxableBase, "CUS-1"), 10);
});

test("line tax allocations add up exactly despite rounding", () => {
  const lines = allocatePosTaxToLines([
    { id: "a", amount: 33.33 },
    { id: "b", amount: 33.33 },
    { id: "c", amount: 33.34 }
  ], 18.01);
  assert.deepEqual(lines.map(line => line.taxAmount), [6, 6, 6.01]);
  assert.equal(sumMoneyInCents(lines.map(line => line.taxAmount)), 1801);
});

test("tiny tax amounts across many lines never create negative allocations", () => {
  const lines = allocatePosTaxToLines(
    Array.from({ length: 6 }, (_, index) => ({ id: String(index), amount: 1 })),
    0.04
  );
  assert.deepEqual(lines.map(line => line.taxAmount), [0.01, 0.01, 0.01, 0.01, 0, 0]);
  assert.equal(sumMoneyInCents(lines.map(line => line.taxAmount)), 4);
  assert.ok(lines.every(line => line.taxAmount >= 0));
});

test("partial returns allocate cumulative line tax without losing rounding cents", () => {
  const first = allocatePosLineTaxForReturn({
    lineTaxAmount: 0.05, soldQuantity: 3, alreadyReturnedQuantity: 0, returnQuantity: 1
  });
  const second = allocatePosLineTaxForReturn({
    lineTaxAmount: 0.05, soldQuantity: 3, alreadyReturnedQuantity: 1, returnQuantity: 1
  });
  const final = allocatePosLineTaxForReturn({
    lineTaxAmount: 0.05, soldQuantity: 3, alreadyReturnedQuantity: 2, returnQuantity: 1
  });
  assert.deepEqual([first, second, final], [0.02, 0.01, 0.02]);
  assert.equal(sumMoneyInCents([first, second, final]), 5);
});

test("partial return tax rejects quantities outside the original invoice line", () => {
  assert.throws(() => allocatePosLineTaxForReturn({
    lineTaxAmount: 1, soldQuantity: 2, alreadyReturnedQuantity: 1, returnQuantity: 2
  }), /cannot exceed/);
});

test("cumulative partial-return tax conserves every cent across many quantities", () => {
  for (let soldQuantity = 1; soldQuantity <= 17; soldQuantity += 1) {
    for (let taxCents = 1; taxCents <= 37; taxCents += 1) {
      let returned = 0;
      let allocatedCents = 0;
      while (returned < soldQuantity) {
        const allocation = allocatePosLineTaxForReturn({
          lineTaxAmount: taxCents / 100,
          soldQuantity,
          alreadyReturnedQuantity: returned,
          returnQuantity: 1
        });
        allocatedCents += Math.round(allocation * 100);
        returned += 1;
      }
      assert.equal(
        allocatedCents,
        taxCents,
        `tax cents ${taxCents}, sold quantity ${soldQuantity}`
      );
    }
  }
});


test("fractional partial returns conserve every original tax cent across uneven quantities", () => {
  for (let soldQuantity = 0.25; soldQuantity <= 3; soldQuantity += 0.25) {
    for (let taxCents = 1; taxCents <= 41; taxCents += 1) {
      const pieces = [soldQuantity * 0.2, soldQuantity * 0.3, soldQuantity * 0.5];
      let returned = 0;
      let allocatedCents = 0;
      for (const quantity of pieces) {
        const allocation = allocatePosLineTaxForReturn({
          lineTaxAmount: taxCents / 100,
          soldQuantity,
          alreadyReturnedQuantity: returned,
          returnQuantity: quantity
        });
        allocatedCents += Math.round(allocation * 100);
        returned += quantity;
      }
      assert.equal(allocatedCents, taxCents, `fractional tax cents ${taxCents}, sold quantity ${soldQuantity}`);
    }
  }
});

test("largest-remainder tax allocation conserves cents across varied line counts", () => {
  for (let lineCount = 1; lineCount <= 25; lineCount += 1) {
    for (let taxCents = 1; taxCents <= 53; taxCents += 1) {
      const lines = Array.from({ length: lineCount }, (_, index) => ({
        id: String(index),
        amount: ((index * 17) % 29) + 1
      }));
      const allocated = allocatePosTaxToLines(lines, taxCents / 100);
      assert.equal(
        sumMoneyInCents(allocated.map(line => line.taxAmount)),
        taxCents,
        `tax cents ${taxCents}, line count ${lineCount}`
      );
      assert.ok(allocated.every(line => line.taxAmount >= 0));
    }
  }
});

test("split tender aggregates methods and leaves change to cash only", () => {
  assert.deepEqual(calculateSplitTender({
    total: 1500,
    allocations: [
      { method: "cash", amount: 500 },
      { method: "jazzcash", amount: 600 },
      { method: "easypaisa", amount: 400 }
    ],
    cashReceived: 700
  }), {
    allocations: [
      { method: "cash", amount: 500, allocationIndex: 0 },
      { method: "jazzcash", amount: 600, allocationIndex: 1 },
      { method: "easypaisa", amount: 400, allocationIndex: 2 }
    ],
    applied: 1500, cashApplied: 500, cashReceived: 700,
    remaining: 0, change: 200
  });
});

test("split tender supports partial payment and no artificial non-cash change", () => {
  const result = calculateSplitTender({
    total: 2000,
    allocations: [{ method: "bank", amount: 700 }, { method: "cash", amount: 300 }],
    cashReceived: 300
  });
  assert.equal(result.remaining, 1000);
  assert.equal(result.change, 0);
});

test("split tender rejects unsupported methods, excess allocation and underfunded cash", () => {
  assert.throws(() => calculateSplitTender({
    total: 100, allocations: [{ method: "crypto", amount: 100 }]
  }), /supported method/);
  assert.throws(() => calculateSplitTender({
    total: 100, allocations: [{ method: "cash", amount: 101 }], cashReceived: 101
  }), /cannot exceed/);
  assert.throws(() => calculateSplitTender({
    total: 100, allocations: [{ method: "cash", amount: 80 }], cashReceived: 50
  }), /less than the cash allocation/);
});

test("split tender rejects physical cash when no cash allocation exists", () => {
  assert.throws(() => calculateSplitTender({
    total: 100,
    allocations: [{ method: "jazzcash", amount: 100 }],
    cashReceived: 50
  }), /requires a cash payment allocation/);
});

test("inclusive line totals remain unchanged because their prices already include tax", () => {
  const lines = allocatePosTaxToLines([
    { id: "ring", amount: 1180 }
  ], 180, "inclusive");
  assert.equal(lines[0].taxAmount, 180);
  assert.equal(lines[0].taxInclusiveTotal, 1180);
});

test("split tender rejects negative and non-finite physical cash values", () => {
  const allocations = [{ method: "cash", amount: 50 }];
  for (const cashReceived of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(
      () => calculateSplitTender({ total: 100, allocations, cashReceived }),
      /finite non-negative amount/
    );
  }
});


test("split tender rejects malformed and oversized invoice totals", () => {
  for (const total of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1000000000000]) {
    assert.throws(
      () => calculateSplitTender({ total, allocations: [] }),
      /Invoice total/
    );
  }
});

test("split tender rejects malformed and oversized payment allocations", () => {
  for (const amount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1000000000000]) {
    assert.throws(
      () => calculateSplitTender({ total: 100, allocations: [{ method: "cash", amount }] }),
      /payment/
    );
  }
});

test("split tender rejects cash received above the supported amount limit", () => {
  assert.throws(
    () => calculateSplitTender({
      total: 100,
      allocations: [{ method: "cash", amount: 50 }],
      cashReceived: 1000000000000
    }),
    /Cash received/
  );
});
