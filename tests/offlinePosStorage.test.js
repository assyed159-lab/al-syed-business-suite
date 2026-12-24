import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {
  saveOfflineBranchSnapshot, getOfflineBranchSnapshot,
  enqueueOfflineSale, listOfflineSales, updateOfflineSaleStatus,
  getOfflineOutboxCount
} from "../src/offlinePosStorage.js";

const uuid = "8f14e45f-ea3d-4b4a-9f2d-123456789abc";
const saleInput = (branchId = "branch-1") => ({
  businessId: "business-1", branchId, userId: "user-1",
  items: [{ productId: "product-1", quantity: 2, unitPrice: 100 }],
  subtotal: 200, discount: 10, total: 190, received: 200,
  paymentMethod: "cash", customerName: "Walk-in"
});

async function resetDatabase() {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("alsyed_business_suite_offline");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Database reset blocked"));
  });
}


test("upgrades the previous IndexedDB schema to user-scoped indexes", async () => {
  await resetDatabase();
  await new Promise((resolve, reject) => {
    const request = indexedDB.open("alsyed_business_suite_offline", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("branch_snapshots", { keyPath: "key" });
      const outbox = db.createObjectStore("sales_outbox", { keyPath: "id" });
      outbox.createIndex("by_branch_status", ["businessId", "branchId", "status"], { unique: false });
      outbox.createIndex("by_created_at", "createdAt", { unique: false });
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  });

  await getOfflineBranchSnapshot({ businessId: "business-1", branchId: "branch-1", userId: "user-1" });
  await new Promise((resolve, reject) => {
    const request = indexedDB.open("alsyed_business_suite_offline");
    request.onsuccess = () => {
      const db = request.result;
      const index = db.transaction("sales_outbox").objectStore("sales_outbox").index("by_branch_status");
      assert.equal(db.version, 2);
      assert.deepEqual(Array.from(index.keyPath), ["businessId", "branchId", "userId", "status"]);
      db.close();
      resolve();
    };
    request.onerror = () => reject(request.error);
  });
});

test("IndexedDB persists snapshots and keeps branches isolated", async () => {
  await resetDatabase();
  await saveOfflineBranchSnapshot({
    businessId: "business-1", branchId: "branch-1", userId: "user-1",
    products: [{ id: "p1", stock: 5 }], customers: [{ id: "c1" }],
    cachedAt: "2026-12-22T10:00:00.000Z"
  });
  const saved = await getOfflineBranchSnapshot({ businessId: "business-1", branchId: "branch-1", userId: "user-1" });
  const otherBranch = await getOfflineBranchSnapshot({ businessId: "business-1", branchId: "branch-2", userId: "user-1" });
  assert.equal(saved.products[0].stock, 5);
  assert.equal(saved.customers.length, 1);
  assert.equal(otherBranch, undefined);
  const otherUser = await getOfflineBranchSnapshot({ businessId: "business-1", branchId: "branch-1", userId: "user-2" });
  assert.equal(otherUser, undefined);
});

test("outbox is durable, branch-scoped, and prevents duplicate transaction IDs", async () => {
  await resetDatabase();
  await enqueueOfflineSale(saleInput(), { id: uuid, createdAt: "2026-12-22T10:00:00.000Z" });
  const branchOne = await listOfflineSales({ businessId: "business-1", branchId: "branch-1", userId: "user-1" });
  const branchTwo = await listOfflineSales({ businessId: "business-1", branchId: "branch-2", userId: "user-1" });
  assert.equal(branchOne.length, 1);
  assert.equal(branchTwo.length, 0);
  const otherUser = await listOfflineSales({ businessId: "business-1", branchId: "branch-1", userId: "user-2" });
  assert.equal(otherUser.length, 0);
  await assert.rejects(() => enqueueOfflineSale(saleInput(), { id: uuid }));
  assert.equal(await getOfflineOutboxCount({ businessId: "business-1", branchId: "branch-1", userId: "user-1" }), 1);
});

test("sale cannot be marked synced without server confirmation", async () => {
  await resetDatabase();
  await enqueueOfflineSale(saleInput(), { id: uuid });
  await assert.rejects(() => updateOfflineSaleStatus({ id: uuid, businessId: "business-1", branchId: "branch-1", userId: "user-2" }, { status: "synced" }));
  await assert.rejects(() => updateOfflineSaleStatus({ id: uuid, businessId: "business-1", branchId: "branch-1", userId: "user-1" }, { status: "synced" }));
  await updateOfflineSaleStatus({ id: uuid, businessId: "business-1", branchId: "branch-1", userId: "user-1" }, { status: "syncing", incrementAttempt: true });
  const pending = await listOfflineSales({ businessId: "business-1", branchId: "branch-1", userId: "user-1", statuses: ["syncing"] });
  assert.equal(pending[0].attempts, 1);
  await updateOfflineSaleStatus({ id: uuid, businessId: "business-1", branchId: "branch-1", userId: "user-1" }, {
    status: "synced", serverSaleId: "server-sale-1", invoiceNumber: "INV-100"
  });
  assert.equal(await getOfflineOutboxCount({ businessId: "business-1", branchId: "branch-1", userId: "user-1" }), 0);
  const synced = await listOfflineSales({ businessId: "business-1", branchId: "branch-1", userId: "user-1", statuses: ["synced"] });
  assert.equal(synced[0].serverSaleId, "server-sale-1");
  assert.equal(synced[0].invoiceNumber, "INV-100");
});

test("missing outbox record fails instead of silently succeeding", async () => {
  await resetDatabase();
  await assert.rejects(() => updateOfflineSaleStatus({ id: uuid, businessId: "business-1", branchId: "branch-1", userId: "user-1" }, { status: "pending" }));
});
