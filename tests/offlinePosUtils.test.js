import test from "node:test";
import assert from "node:assert/strict";
import { createOfflineSaleEnvelope, isRetryableOfflineSyncError } from "../src/offlinePosUtils.js";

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
  customerName: "Walk-in"
};
const uuid = "8f14e45f-ea3d-4b4a-9f2d-123456789abc";

test("offline sale envelope is versioned, branch-scoped, and starts pending", () => {
  const sale = createOfflineSaleEnvelope(validSale, { id: uuid, createdAt: "2026-12-22T10:00:00.000Z" });
  assert.equal(sale.id, uuid);
  assert.equal(sale.schemaVersion, 1);
  assert.equal(sale.status, "pending");
  assert.equal(sale.businessId, "business-1");
  assert.equal(sale.branchId, "branch-1");
  assert.equal(sale.sale.items[0].quantity, 2);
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


test("offline sale stores and replays the exact tax configuration captured with the quote", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const sale = createOfflineSaleEnvelope({
    ...validSale,
    expectedTaxSettings: { enabled: false, rate: 0, label: "Sales Tax", mode: "exclusive" }
  }, { id: uuid });
  assert.deepEqual(sale.sale.expectedTaxSettings, {
    enabled: false, rate: 0, label: "Sales Tax", mode: "exclusive"
  });
  assert.deepEqual(buildOfflinePosReplayPayload(sale).expected_tax_settings, {
    enabled: false, rate: 0, label: "Sales Tax", mode: "exclusive"
  });
});

test("offline sale rejects invalid captured tax rates and labels", () => {
  assert.throws(() => createOfflineSaleEnvelope({
    ...validSale, expectedTaxSettings: { enabled: true, rate: 101, label: "Tax", mode: "exclusive" }
  }, { id: uuid }));
  assert.throws(() => createOfflineSaleEnvelope({
    ...validSale, expectedTaxSettings: { enabled: true, rate: 5, label: "x".repeat(41), mode: "inclusive" }
  }, { id: uuid }));
});

test("legacy offline envelopes replay with an explicit tax-free configuration", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const envelope = createOfflineSaleEnvelope(validSale, { id: uuid });
  delete envelope.sale.expectedTaxSettings;
  assert.deepEqual(buildOfflinePosReplayPayload(envelope).expected_tax_settings, {
    enabled: false, rate: 0, label: "Tax", mode: "exclusive"
  });
});


test("offline split tender stores exact allocations and physical cash separately", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const sale = createOfflineSaleEnvelope({
    ...validSale,
    received: 190,
    paymentAllocations: [
      { method: "cash", amount: 100 },
      { method: "jazzcash", amount: 90 }
    ],
    cashReceived: 110
  }, { id: uuid });
  assert.deepEqual(sale.sale.paymentAllocations, [
    { method: "cash", amount: 100 },
    { method: "jazzcash", amount: 90 }
  ]);
  assert.equal(sale.sale.received, 190);
  assert.equal(sale.sale.cashReceived, 110);
  const payload = buildOfflinePosReplayPayload(sale);
  assert.deepEqual(payload.payment_allocations, sale.sale.paymentAllocations);
  assert.equal(payload.cash_received, 110);
  assert.equal(payload.received, 190);
  assert.equal(payload.payment_method, "other");
});

test("offline split tender rejects overpayment, underfunded cash, and unsupported methods", () => {
  assert.throws(() => createOfflineSaleEnvelope({
    ...validSale,
    paymentAllocations: [
      { method: "cash", amount: 150 },
      { method: "jazzcash", amount: 50 }
    ],
    cashReceived: 150
  }, { id: uuid }), /cannot exceed/i);
  assert.throws(() => createOfflineSaleEnvelope({
    ...validSale,
    paymentAllocations: [{ method: "cash", amount: 100 }],
    cashReceived: 90
  }, { id: uuid }), /cannot be less/i);
  assert.throws(() => createOfflineSaleEnvelope({
    ...validSale,
    paymentAllocations: [{ method: "crypto", amount: 190 }],
    cashReceived: 0
  }, { id: uuid }), /supported method/i);
});

test("offline split tender preserves unpaid balance for later customer collection", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const sale = createOfflineSaleEnvelope({
    ...validSale,
    received: 120,
    paymentAllocations: [
      { method: "cash", amount: 70 },
      { method: "easypaisa", amount: 50 }
    ],
    cashReceived: 70
  }, { id: uuid });
  const payload = buildOfflinePosReplayPayload(sale);
  assert.equal(payload.received, 120);
  assert.equal(payload.payment_allocations.reduce((sum, entry) => sum + entry.amount, 0), 120);
  assert.equal(payload.cash_received, 70);
});


test("legacy pending offline rows without allocation fields replay as their original single tender", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const envelope = createOfflineSaleEnvelope(validSale, { id: uuid });
  delete envelope.sale.paymentAllocations;
  delete envelope.sale.cashReceived;
  envelope.sale.received = 200;
  const payload = buildOfflinePosReplayPayload(envelope);
  assert.deepEqual(payload.payment_allocations, [{ method: "cash", amount: 190 }]);
  assert.equal(payload.cash_received, 200);
  assert.equal(payload.received, 190);
});


test("server success followed by local confirmation failure safely replays the same idempotency key", async () => {
  const { syncOfflinePosOutbox } = await import("../src/offlinePosSync.js");
  const original = createOfflineSaleEnvelope(validSale, { id: uuid });
  let savedRow = { ...original };
  const serverSales = new Map();
  let commitAttempts = 0;
  let localSyncedWriteFailsOnce = true;
  const dependencies = {
    expectedContext: { businessId: "business-1", branchId: "branch-1", userId: "user-1" },
    getCurrentContext: () => ({ businessId: "business-1", branchId: "branch-1", userId: "user-1", online: true }),
    isOnline: true,
    listSales: async () => savedRow.status === "synced" ? [] : [savedRow],
    updateSaleStatus: async (_scope, update) => {
      if (update.status === "synced" && localSyncedWriteFailsOnce) {
        localSyncedWriteFailsOnce = false;
        throw new Error("IndexedDB transaction failed after server confirmation");
      }
      savedRow = {
        ...savedRow,
        status: update.status,
        serverSaleId: update.serverSaleId || savedRow.serverSaleId,
        invoiceNumber: update.invoiceNumber || savedRow.invoiceNumber
      };
    },
    commitSale: async args => {
      commitAttempts += 1;
      if (!serverSales.has(args.idempotencyKey)) {
        serverSales.set(args.idempotencyKey, {
          success: true,
          sale_id: "server-sale-once",
          invoice_number: "INV-ONCE"
        });
      }
      return serverSales.get(args.idempotencyKey);
    }
  };

  const first = await syncOfflinePosOutbox(dependencies);
  assert.equal(first.retryable, 1);
  assert.equal(savedRow.status, "pending");
  assert.equal(serverSales.size, 1);

  const second = await syncOfflinePosOutbox(dependencies);
  assert.equal(second.synced, 1);
  assert.equal(commitAttempts, 2);
  assert.equal(serverSales.size, 1);
  assert.equal(savedRow.status, "synced");
  assert.equal(savedRow.serverSaleId, "server-sale-once");
  assert.equal(savedRow.invoiceNumber, "INV-ONCE");
});


test("offline outbox preserves customer identity and address for the cloud invoice", async () => {
  const { buildOfflinePosReplayPayload } = await import("../src/offlinePosUtils.js");
  const envelope = createOfflineSaleEnvelope({
    ...validSale,
    customerId: "customer-123",
    customerName: "Customer Name",
    customerPhone: "03001234567",
    customerAddress: "Shop 4, Main Market"
  }, { id: uuid });
  const payload = buildOfflinePosReplayPayload(envelope);
  assert.equal(payload.customer_id, "customer-123");
  assert.equal(payload.customer_name, "Customer Name");
  assert.equal(payload.customer_phone, "03001234567");
  assert.equal(payload.customer_address, "Shop 4, Main Market");
});


test("offline recovery payment summary shows split allocations, cash change, and remaining due", async () => {
  const { getOfflineSalePaymentSummary } = await import("../src/offlinePosUtils.js");
  const summary = getOfflineSalePaymentSummary({
    total: 190,
    received: 190,
    paymentMethod: "other",
    paymentAllocations: [
      { method: "cash", amount: 100 },
      { method: "jazzcash", amount: 90 }
    ],
    cashReceived: 110
  });
  assert.equal(summary.applied, 190);
  assert.equal(summary.remaining, 0);
  assert.equal(summary.cashReceived, 110);
  assert.equal(summary.change, 10);
});

test("offline recovery payment summary remains compatible with legacy single-cash records", async () => {
  const { getOfflineSalePaymentSummary } = await import("../src/offlinePosUtils.js");
  const summary = getOfflineSalePaymentSummary({
    total: 190, received: 200, paymentMethod: "cash"
  });
  assert.equal(summary.applied, 190);
  assert.equal(summary.cashReceived, 200);
  assert.equal(summary.change, 10);
});


test("offline replay confirms an in-flight sale only against its original shop and pauses the next sale after account switch", async () => {
  const { syncOfflinePosOutbox } = await import("../src/offlinePosSync.js");
  const first = createOfflineSaleEnvelope(validSale, { id: uuid });
  const second = createOfflineSaleEnvelope(validSale, {
    id: "8f14e45f-ea3d-4b4a-9f2d-123456789001"
  });
  let active = { businessId: "business-1", branchId: "branch-1", userId: "user-1", online: true };
  const updates = [];
  const commits = [];
  const result = await syncOfflinePosOutbox({
    expectedContext: { businessId: "business-1", branchId: "branch-1", userId: "user-1" },
    getCurrentContext: () => active,
    isOnline: true,
    listSales: async () => [first, second],
    updateSaleStatus: async (scope, update) => updates.push({ scope, update }),
    commitSale: async args => {
      commits.push(args);
      assert.equal(args.businessId, "business-1");
      active = { businessId: "business-2", branchId: "branch-9", userId: "user-2", online: true };
      return { success: true, sale_id: "sale-original-shop", invoice_number: "INV-ORIGINAL" };
    }
  });

  assert.deepEqual(result, {
    synced: 1, conflicts: 0, retryable: 0, stopped: "identity-changed"
  });
  assert.equal(commits.length, 1);
  assert.equal(updates.length, 2);
  assert.deepEqual(updates[1], {
    scope: {
      id: uuid, businessId: "business-1", branchId: "branch-1", userId: "user-1"
    },
    update: {
      status: "synced", serverSaleId: "sale-original-shop", invoiceNumber: "INV-ORIGINAL"
    }
  });
});


test("offline checkout feature flag defaults to disabled until server replay is released", async () => {
  const { isOfflinePosCheckoutEnabled } = await import("../src/offlinePosUtils.js");
  assert.equal(isOfflinePosCheckoutEnabled(undefined), false);
  assert.equal(isOfflinePosCheckoutEnabled(null), false);
  assert.equal(isOfflinePosCheckoutEnabled(false), false);
  assert.equal(isOfflinePosCheckoutEnabled("false"), false);
  assert.equal(isOfflinePosCheckoutEnabled(""), false);
  assert.equal(isOfflinePosCheckoutEnabled("true"), true);
  assert.equal(isOfflinePosCheckoutEnabled(true), true);
});
