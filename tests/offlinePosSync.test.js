import test from "node:test";
import assert from "node:assert/strict";
import { syncOfflinePosOutbox } from "../src/offlinePosSync.js";

const context = { businessId: "business-1", branchId: "branch-1", userId: "user-1", online: true };
const makeSale = (id = "10000000-0000-4000-8000-000000000001") => ({
  id, schemaVersion: 1, businessId: context.businessId, branchId: context.branchId,
  userId: context.userId, status: "pending", attempts: 0,
  sale: {
    customerId: null, customerName: "Walk-in", customerPhone: "",
    items: [{ productId: "product-1", quantity: 2, unitPrice: 125 }],
    subtotal: 250, discount: 0, total: 250, received: 250, paymentMethod: "cash"
  }
});

function harness({ rows = [makeSale()], commitSale, getCurrentContext = () => context } = {}) {
  const updates = [];
  const commits = [];
  return {
    updates,
    commits,
    run: options => syncOfflinePosOutbox({
      expectedContext: context,
      getCurrentContext,
      isOnline: true,
      listSales: async () => rows,
      updateSaleStatus: async (scope, update) => updates.push({ scope, update }),
      commitSale: async input => {
        commits.push(input);
        if (commitSale) return commitSale(input);
        return { success: true, sale_id: "server-sale-1", invoice_number: "INV-1001" };
      },
      ...options
    })
  };
}

test("replays pending sales with the original outbox ID as the idempotency key", async () => {
  const h = harness();
  const result = await h.run();
  assert.deepEqual(result, { synced: 1, conflicts: 0, retryable: 0, stopped: null });
  assert.equal(h.commits.length, 1);
  assert.equal(h.commits[0].idempotencyKey, "10000000-0000-4000-8000-000000000001");
  assert.deepEqual(h.commits[0].payload.items, [{
    product_id: "product-1", quantity: 2, expected_unit_price: 125
  }]);
  assert.equal(h.updates[0].update.status, "syncing");
  assert.equal(h.updates[1].update.status, "synced");
  assert.equal(h.updates[1].update.invoiceNumber, "INV-1001");
});

test("keeps transient failures pending and stops replay to preserve ordering", async () => {
  const h = harness({
    rows: [makeSale(), makeSale("20000000-0000-4000-8000-000000000002")],
    commitSale: async () => { const error = new Error("temporary gateway failure"); error.status = 503; throw error; }
  });
  const result = await h.run();
  assert.equal(result.retryable, 1);
  assert.equal(result.synced, 0);
  assert.equal(h.commits.length, 1);
  assert.equal(h.updates.at(-1).update.status, "pending");
});

test("marks price or permission failures as conflicts without deleting the outbox row", async () => {
  const h = harness({
    commitSale: async () => { const error = new Error("Offline price changed for product"); error.status = 400; throw error; }
  });
  const result = await h.run();
  assert.equal(result.conflicts, 1);
  assert.equal(h.updates.at(-1).update.status, "conflict");
  assert.match(h.updates.at(-1).update.lastError, /price changed/i);
});

test("stops before network replay when the active business, branch or user changes", async () => {
  let reads = 0;
  const h = harness({
    getCurrentContext: () => (++reads === 1 ? context : { ...context, businessId: "business-2" })
  });
  const result = await h.run();
  assert.equal(result.stopped, "identity-changed");
  assert.equal(h.commits.length, 0);
  assert.equal(h.updates.at(-1).update.status, "pending");
});

test("does not read or replay the outbox while offline", async () => {
  let listed = false;
  const result = await syncOfflinePosOutbox({
    expectedContext: context,
    getCurrentContext: () => context,
    isOnline: false,
    listSales: async () => { listed = true; return []; },
    updateSaleStatus: async () => {},
    commitSale: async () => { throw new Error("must not run"); }
  });
  assert.equal(result.stopped, "offline-or-identity-changed");
  assert.equal(listed, false);
});
