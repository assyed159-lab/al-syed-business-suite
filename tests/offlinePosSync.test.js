import test from "node:test";
import assert from "node:assert/strict";
import { syncOfflinePosOutbox } from "../src/offlinePosSync.js";

const context = { businessId: "business-1", branchId: "branch-1", userId: "user-1", online: true };
const makeSale = (id, overrides = {}) => ({
  id,
  businessId: context.businessId,
  branchId: context.branchId,
  userId: context.userId,
  status: "pending",
  schemaVersion: 2,
  sale: {
    items: [{ productId: "product-1", quantity: 1, unitPrice: 100 }],
    subtotal: 100,
    discount: 0,
    total: 100,
    taxableBase: 100,
    taxAmount: 0,
    taxSettings: { enabled: false, rate: 0, label: "Tax", mode: "exclusive" },
    received: 100,
    paymentAllocations: [{ method: "cash", amount: 100 }],
    cashReceived: 100,
    paymentMethod: "cash"
  },
  ...overrides
});

function harness({ rows = [], current = { ...context }, commitSale } = {}) {
  const updates = [];
  const commits = [];
  return {
    updates,
    commits,
    runner: () => syncOfflinePosOutbox({
      expectedContext: { ...context },
      getCurrentContext: () => current,
      isOnline: true,
      listSales: async () => rows,
      updateSaleStatus: async (scope, update) => updates.push({ scope, update }),
      commitSale: async args => {
        commits.push(args);
        return commitSale ? commitSale(args) : {
          success: true, sale_id: "cloud-sale-1", invoice_number: "INV-001"
        };
      }
    })
  };
}

test("refuses replay while offline or when active identity does not match", async () => {
  let called = false;
  const base = {
    expectedContext: { ...context },
    getCurrentContext: () => ({ ...context, userId: "another-user" }),
    isOnline: true,
    listSales: async () => { called = true; return []; },
    updateSaleStatus: async () => {},
    commitSale: async () => { called = true; }
  };
  const identityMismatch = await syncOfflinePosOutbox(base);
  assert.equal(identityMismatch.stopped, "offline-or-identity-changed");
  assert.equal(called, false);

  const offline = await syncOfflinePosOutbox({
    ...base,
    getCurrentContext: () => ({ ...context }),
    isOnline: false
  });
  assert.equal(offline.stopped, "offline-or-identity-changed");
  assert.equal(called, false);
});

test("replays in supplied creation order and marks only server-confirmed rows synced", async () => {
  const rows = [
    makeSale("8f14e45f-ea3d-4b4a-9f2d-123456789001"),
    makeSale("8f14e45f-ea3d-4b4a-9f2d-123456789002")
  ];
  const h = harness({ rows });
  const result = await h.runner();
  assert.deepEqual(result, { synced: 2, conflicts: 0, retryable: 0, stopped: null });
  assert.deepEqual(h.commits.map(call => call.idempotencyKey), rows.map(row => row.id));
  assert.equal(h.updates.filter(entry => entry.update.status === "synced").length, 2);
  assert.deepEqual(h.updates.filter(entry => entry.update.status === "synced").map(entry => entry.update.invoiceNumber), ["INV-001", "INV-001"]);
  assert.ok(h.updates.every(entry =>
    entry.scope.businessId === context.businessId &&
    entry.scope.branchId === context.branchId &&
    entry.scope.userId === context.userId
  ));
});

test("keeps a retryable network failure pending with the original transaction ID", async () => {
  const row = makeSale("8f14e45f-ea3d-4b4a-9f2d-123456789003");
  const h = harness({
    rows: [row],
    commitSale: async () => { throw Object.assign(new Error("network timeout"), { status: 0 }); }
  });
  const result = await h.runner();
  assert.equal(result.retryable, 1);
  assert.equal(result.conflicts, 0);
  assert.equal(h.commits[0].idempotencyKey, row.id);
  assert.deepEqual(h.updates.map(entry => entry.update.status), ["syncing", "pending"]);
});

test("retains a stale price or stock rejection as a conflict instead of retrying forever", async () => {
  const h = harness({
    rows: [makeSale("8f14e45f-ea3d-4b4a-9f2d-123456789004")],
    commitSale: async () => { throw Object.assign(new Error("Offline price changed for product"), { status: 400 }); }
  });
  const result = await h.runner();
  assert.equal(result.conflicts, 1);
  assert.equal(result.retryable, 0);
  assert.deepEqual(h.updates.map(entry => entry.update.status), ["syncing", "conflict"]);
});

test("pauses before network submission when business, branch, or user changes during status update", async () => {
  let reads = 0;
  let submitted = false;
  const updates = [];
  const result = await syncOfflinePosOutbox({
    expectedContext: { ...context },
    getCurrentContext: () => {
      reads += 1;
      return reads >= 3 ? { ...context, branchId: "branch-2" } : { ...context };
    },
    isOnline: true,
    listSales: async () => [makeSale("8f14e45f-ea3d-4b4a-9f2d-123456789005")],
    updateSaleStatus: async (scope, update) => updates.push({ scope, update }),
    commitSale: async () => { submitted = true; throw new Error("Should not submit"); }
  });
  assert.equal(result.stopped, "identity-changed");
  assert.equal(submitted, false);
  assert.deepEqual(updates.map(entry => entry.update.status), ["syncing", "pending"]);
  assert.equal(updates[1].scope.branchId, "branch-1");
});

test("does not submit a row belonging to a different tenant or unsupported state", async () => {
  const rows = [
    makeSale("8f14e45f-ea3d-4b4a-9f2d-123456789006", { businessId: "business-2" }),
    makeSale("8f14e45f-ea3d-4b4a-9f2d-123456789007", { status: "conflict" })
  ];
  const h = harness({ rows });
  const result = await h.runner();
  assert.deepEqual(result, { synced: 0, conflicts: 0, retryable: 0, stopped: null });
  assert.equal(h.commits.length, 0);
  assert.equal(h.updates.length, 0);
});
