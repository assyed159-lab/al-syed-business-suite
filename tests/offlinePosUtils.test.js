import test from "node:test";
import assert from "node:assert/strict";
import { calculateOfflinePosQuote, createOfflineSaleEnvelope, isOfflinePosCheckoutEnabled, isRetryableOfflineSyncError } from "../src/offlinePosUtils.js";

test("offline POS checkout is disabled by default and requires literal true opt-in", () => {
  assert.equal(isOfflinePosCheckoutEnabled(undefined), false);
  assert.equal(isOfflinePosCheckoutEnabled(""), false);
  assert.equal(isOfflinePosCheckoutEnabled("false"), false);
  assert.equal(isOfflinePosCheckoutEnabled("TRUE"), true);
  assert.equal(isOfflinePosCheckoutEnabled("true "), true);
  assert.equal(isOfflinePosCheckoutEnabled("1"), false);
});

test("offline POS quote applies verified inclusive and exclusive tax settings", () => {
  const exclusive = calculateOfflinePosQuote({
    subtotal: 200, discount: 10,
    taxSettings: { enabled: true, rate: 5, label: "GST", mode: "exclusive" }
  });
  assert.equal(exclusive.taxableBase, 190);
  assert.equal(exclusive.taxAmount, 9.5);
  assert.equal(exclusive.total, 199.5);

  const inclusive = calculateOfflinePosQuote({
    subtotal: 210, discount: 0,
    taxSettings: { enabled: true, rate: 5, label: "GST", mode: "inclusive" }
  });
  assert.equal(inclusive.total, 210);
  assert.equal(inclusive.taxAmount, 10);
  assert.throws(() => calculateOfflinePosQuote({ subtotal: 200, discount: 0, taxSettings: null }));
  assert.throws(() => calculateOfflinePosQuote({
    subtotal: 200, discount: 0,
    taxSettings: { enabled: true, rate: 5, label: "GST", mode: "invalid" }
  }));
  assert.throws(() => calculateOfflinePosQuote({
    subtotal: 200, discount: 250,
    taxSettings: { enabled: false, rate: 0, label: "Tax", mode: "exclusive" }
  }));
});

const validSale = {
  businessId: "business-1",
  branchId: "branch-1",
  userId: "user-1",
  items: [{ productId: "product-1", quantity: 2, unitPrice: 100 }],
  subtotal: 200,
  discount: 10,
  total: 190,
  received: 200,
  paymentMethod: "cash",
  customerName: "Walk-in",
  customerAddress: "Shop 12, Main Market"
};
const uuid = "8f14e45f-ea3d-4b4a-9f2d-123456789abc";

test("offline sale envelope is versioned, branch-scoped, and starts pending", () => {
  const sale = createOfflineSaleEnvelope(validSale, { id: uuid, createdAt: "2026-12-22T10:00:00.000Z" });
  assert.equal(sale.id, uuid);
  assert.equal(sale.schemaVersion, 2);
  assert.equal(sale.status, "pending");
  assert.equal(sale.businessId, "business-1");
  assert.equal(sale.branchId, "branch-1");
  assert.equal(sale.sale.items[0].quantity, 2);
  assert.equal(sale.sale.customerAddress, "Shop 12, Main Market");
  assert.equal(sale.serverSaleId, null);
});

test("offline sale envelope rejects missing identity, empty cart, and invalid amounts", () => {
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, branchId: "" }, { id: uuid }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, items: [] }, { id: uuid }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, total: -1 }, { id: uuid }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, discount: 250 }, { id: uuid }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, subtotal: 199 }, { id: uuid }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, total: 180 }, { id: uuid }));
});

test("offline sale envelope rejects invalid product quantities and prices", () => {
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, items: [{ productId: "p1", quantity: 0, unitPrice: 1 }] }, { id: uuid }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, items: [{ productId: "p1", quantity: 1, unitPrice: -1 }] }, { id: uuid }));
});

test("offline sale envelope accepts fractional jewelry quantities and verifies line totals", () => {
  const sale = createOfflineSaleEnvelope({ ...validSale, items: [{ productId: "gold-1", quantity: 1.25, unitPrice: 160 }], subtotal: 200 }, { id: uuid });
  assert.equal(sale.sale.items[0].quantity, 1.25);
});

test("offline sale envelope normalizes bank transfer and accepts the bank payment method", () => {
  const transfer = createOfflineSaleEnvelope({ ...validSale, paymentMethod: "Bank Transfer" }, { id: uuid });
  assert.equal(transfer.sale.paymentMethod, "bank");
  const bank = createOfflineSaleEnvelope({ ...validSale, paymentMethod: "bank" }, { id: uuid });
  assert.equal(bank.sale.paymentMethod, "bank");
});

test("offline sale envelope rejects unsupported payment methods and non-UUID identifiers", () => {
  assert.throws(() => createOfflineSaleEnvelope(validSale, { id: "not-a-uuid" }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, paymentMethod: "crypto" }, { id: uuid }));
});

test("offline sync retries transient errors but not ordinary validation errors", () => {
  assert.equal(isRetryableOfflineSyncError(new Error("Network connection failed")), true);
  assert.equal(isRetryableOfflineSyncError({ status: 503 }), true);
  assert.equal(isRetryableOfflineSyncError({ status: 409, message: "Stock conflict" }), false);
  assert.equal(isRetryableOfflineSyncError({ status: 403 }), false);
});

test("offline sale envelope rejects malformed timestamps and non-finite values", () => {
  assert.throws(() => createOfflineSaleEnvelope(validSale, { id: uuid, createdAt: "not-a-date" }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, received: Infinity }, { id: uuid }));
  assert.throws(() => createOfflineSaleEnvelope({ ...validSale, items: [{ productId: "p1", quantity: NaN, unitPrice: 1 }] }, { id: uuid }));
});

test("offline sync retries rate limits and timeouts but not stock conflicts", () => {
  assert.equal(isRetryableOfflineSyncError({ status: 429 }), true);
  assert.equal(isRetryableOfflineSyncError({ status: 408 }), true);
  assert.equal(isRetryableOfflineSyncError({ status: 409, message: "Insufficient stock" }), false);
});

test("offline replay payload maps cached prices without trusting cached totals", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const envelope = createOfflineSaleEnvelope(validSale, { id: uuid });
  const payload = buildOfflinePosReplayPayload(envelope);
  assert.equal(payload.branch_id, "branch-1");
  assert.equal(payload.customer_name, "Walk-in");
  assert.equal(payload.payment_method, "cash");
  assert.equal(payload.voucher_code, null);
  assert.deepEqual(payload.items, [{
    product_id: "product-1", quantity: 2, expected_unit_price: 100
  }]);
  assert.equal("total" in payload, false);
  assert.equal("subtotal" in payload, false);
});

test("offline replay payload rejects unsupported, conflicted, or malformed records", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const envelope = createOfflineSaleEnvelope(validSale, { id: uuid });
  assert.throws(() => buildOfflinePosReplayPayload({ ...envelope, status: "synced" }));
  assert.throws(() => buildOfflinePosReplayPayload({ ...envelope, status: "conflict" }));
  assert.throws(() => buildOfflinePosReplayPayload({
    ...envelope, sale: { ...envelope.sale, voucherCode: "SAVE10" }
  }));
  assert.throws(() => buildOfflinePosReplayPayload({
    ...envelope, sale: { ...envelope.sale, items: [{ productId: "p1", quantity: 1, unitPrice: 1.001 }] }
  }));
  const fractionalPrice = createOfflineSaleEnvelope({
    ...validSale, items: [{ productId: "p1", quantity: 1, unitPrice: 19.99 }],
    subtotal: 19.99, discount: 0, total: 19.99, received: 20
  }, { id: uuid });
  assert.equal(buildOfflinePosReplayPayload(fractionalPrice).items[0].expected_unit_price, 19.99);
});

test("offline outbox replay processes sequentially and records server confirmations", async () => {
  const { syncOfflinePosOutbox } = await import("../src/offlinePosSync.js");
  const envelope = createOfflineSaleEnvelope(validSale, { id: uuid });
  const events = [];
  const result = await syncOfflinePosOutbox({
    expectedContext: { businessId: "business-1", branchId: "branch-1", userId: "user-1" },
    getCurrentContext: () => ({ businessId: "business-1", branchId: "branch-1", userId: "user-1", online: true }),
    isOnline: true,
    listSales: async () => [envelope],
    updateSaleStatus: async (scope, update) => events.push({ scope, update }),
    commitSale: async args => {
      assert.equal(args.idempotencyKey, uuid);
      assert.equal(args.payload.items[0].expected_unit_price, 100);
      return { success: true, sale_id: "server-sale-1", invoice_number: "INV-1" };
    }
  });
  assert.deepEqual(result, { synced: 1, conflicts: 0, retryable: 0, stopped: null });
  assert.deepEqual(events.map(e => e.update.status), ["syncing", "synced"]);
});

test("offline outbox replay keeps network failures pending and marks business conflicts", async () => {
  const { syncOfflinePosOutbox } = await import("../src/offlinePosSync.js");
  const envelope = createOfflineSaleEnvelope(validSale, { id: uuid });
  for (const [error, expectedStatus, expectedCount] of [
    [new Error("Network connection failed"), "pending", "retryable"],
    [Object.assign(new Error("Offline price changed"), { status: 400 }), "conflict", "conflicts"]
  ]) {
    const statuses = [];
    const result = await syncOfflinePosOutbox({
      expectedContext: { businessId: "business-1", branchId: "branch-1", userId: "user-1" },
      getCurrentContext: () => ({ businessId: "business-1", branchId: "branch-1", userId: "user-1", online: true }),
      isOnline: true,
      listSales: async () => [envelope],
      updateSaleStatus: async (_scope, update) => statuses.push(update.status),
      commitSale: async () => { throw error; }
    });
    assert.deepEqual(statuses, ["syncing", expectedStatus]);
    assert.equal(result[expectedCount], 1);
  }
});

test("offline outbox replay stops before reading another user's queue", async () => {
  const { syncOfflinePosOutbox } = await import("../src/offlinePosSync.js");
  let listed = false;
  const result = await syncOfflinePosOutbox({
    expectedContext: { businessId: "business-1", branchId: "branch-1", userId: "user-1" },
    getCurrentContext: () => ({ businessId: "business-1", branchId: "branch-1", userId: "user-2", online: true }),
    isOnline: true,
    listSales: async () => { listed = true; return []; },
    updateSaleStatus: async () => {},
    commitSale: async () => ({})
  });
  assert.equal(listed, false);
  assert.equal(result.stopped, "offline-or-identity-changed");
});


test("offline outbox replay pauses before network submission if identity changes during the syncing write", async () => {
  const { syncOfflinePosOutbox } = await import("../src/offlinePosSync.js");
  const envelope = createOfflineSaleEnvelope(validSale, { id: uuid });
  const expected = { businessId: "business-1", branchId: "branch-1", userId: "user-1", online: true };
  let contextReads = 0;
  let commitCalls = 0;
  const statusUpdates = [];
  const result = await syncOfflinePosOutbox({
    expectedContext: expected,
    getCurrentContext: () => {
      contextReads += 1;
      return contextReads < 3
        ? expected
        : { ...expected, businessId: "business-2" };
    },
    isOnline: true,
    listSales: async () => [envelope],
    updateSaleStatus: async (_scope, update) => statusUpdates.push(update),
    commitSale: async () => {
      commitCalls += 1;
      return { success: true, sale_id: "must-not-run", invoice_number: "MUST-NOT-RUN" };
    }
  });

  assert.equal(commitCalls, 0);
  assert.deepEqual(statusUpdates.map(update => update.status), ["syncing", "pending"]);
  assert.match(statusUpdates[1].lastError, /active business, branch, or user changed/i);
  assert.deepEqual(result, {
    synced: 0, conflicts: 0, retryable: 0, stopped: "identity-changed"
  });
});


test("offline envelope captures tax settings and rejects a total inconsistent with its tax quote", () => {
  const taxed = createOfflineSaleEnvelope({
    ...validSale,
    subtotal: 200,
    discount: 10,
    taxEnabled: true,
    taxRate: 5,
    taxLabel: "GST",
    taxMode: "exclusive",
    total: 199.5,
    received: 199.5,
    paymentMethod: "cash"
  }, { id: uuid });
  assert.equal(taxed.sale.taxAmount, 9.5);
  assert.equal(taxed.sale.taxableBase, 190);
  assert.deepEqual(taxed.sale.taxSettings, { enabled: true, rate: 5, label: "GST", mode: "exclusive" });
  assert.throws(() => createOfflineSaleEnvelope({
    ...validSale, taxEnabled: true, taxRate: 5, total: 190
  }, { id: uuid }), /tax quote/i);
});

test("offline envelope preserves split tender allocations and physical cash change", () => {
  const split = createOfflineSaleEnvelope({
    ...validSale,
    total: 190,
    received: 190,
    paymentAllocations: [
      { method: "cash", amount: 50 },
      { method: "jazzcash", amount: 140 }
    ],
    cashReceived: 55
  }, { id: uuid });
  assert.equal(split.sale.paymentMethod, "other");
  assert.deepEqual(split.sale.paymentAllocations, [
    { method: "cash", amount: 50, allocationIndex: 0 },
    { method: "jazzcash", amount: 140, allocationIndex: 1 }
  ]);
  assert.equal(split.sale.cashReceived, 55);
});

test("offline replay payload includes captured tax settings and split tenders", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const envelope = createOfflineSaleEnvelope({
    ...validSale,
    total: 190,
    received: 190,
    taxEnabled: true,
    taxRate: 5,
    taxLabel: "GST",
    taxMode: "exclusive",
    subtotal: 200,
    discount: 0,
    total: 210,
    received: 210,
    paymentAllocations: [
      { method: "cash", amount: 100 },
      { method: "easypaisa", amount: 110 }
    ],
    cashReceived: 100
  }, { id: uuid });
  const payload = buildOfflinePosReplayPayload(envelope);
  assert.deepEqual(payload.expected_tax_settings, { enabled: true, rate: 5, label: "GST", mode: "exclusive" });
  assert.deepEqual(payload.payment_allocations, [
    { method: "cash", amount: 100 },
    { method: "easypaisa", amount: 110 }
  ]);
  assert.equal(payload.cash_received, 100);
  assert.equal(payload.received, 210);
  assert.equal(payload.customer_address, "Shop 12, Main Market");
});


test("offline envelope preserves the canonical POS expectedTaxSettings object", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const envelope = createOfflineSaleEnvelope({
    ...validSale,
    expectedTaxSettings: { enabled: false, rate: 5, label: "GST", mode: "inclusive" }
  }, { id: uuid });
  assert.deepEqual(envelope.sale.taxSettings, {
    enabled: false, rate: 5, label: "GST", mode: "inclusive"
  });
  const payload = buildOfflinePosReplayPayload(envelope);
  assert.deepEqual(payload.expected_tax_settings, {
    enabled: false, rate: 5, label: "GST", mode: "inclusive"
  });
});

test("offline envelope refuses voucher redemption instead of converting it into a manual discount", () => {
  assert.throws(() => createOfflineSaleEnvelope({
    ...validSale,
    voucherCode: "SAVE10"
  }, { id: uuid }), /voucher redemption/i);
});
