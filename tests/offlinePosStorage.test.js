import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {
  saveOfflineBranchSnapshot, getOfflineBranchSnapshot,
  enqueueOfflineSale, listOfflineSales, updateOfflineSaleStatus,
  getOfflineOutboxCount, clearOfflineUserCache
} from "../src/offlinePosStorage.js";

const uuid = "8f14e45f-ea3d-4b4a-9f2d-123456789abc";
const saleInput = (branchId = "branch-1", userId = "user-1", businessId = "business-1") => ({
  businessId, branchId, userId,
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

test("safe logout cleanup removes user snapshots and synced rows but preserves every unsynced sale", async () => {
  await resetDatabase();
  await saveOfflineBranchSnapshot({
    businessId: "business-1", branchId: "branch-1", userId: "user-1",
    products: [{ id: "p1" }]
  });
  await saveOfflineBranchSnapshot({
    businessId: "business-1", branchId: "branch-1", userId: "user-2",
    products: [{ id: "p2" }]
  });
  await saveOfflineBranchSnapshot({
    businessId: "business-2", branchId: "branch-1", userId: "user-1",
    products: [{ id: "p3" }]
  });

  const pendingId = uuid;
  const syncingId = "8f14e45f-ea3d-4b4a-9f2d-123456789001";
  const conflictId = "8f14e45f-ea3d-4b4a-9f2d-123456789002";
  const syncedId = "8f14e45f-ea3d-4b4a-9f2d-123456789003";
  const otherUserId = "8f14e45f-ea3d-4b4a-9f2d-123456789004";

  await enqueueOfflineSale(saleInput("branch-1"), { id: pendingId });
  await enqueueOfflineSale(saleInput("branch-2"), { id: syncingId });
  await enqueueOfflineSale(saleInput("branch-3"), { id: conflictId });
  await enqueueOfflineSale(saleInput("branch-4"), { id: syncedId });
  await enqueueOfflineSale(saleInput("branch-1", "user-2"), { id: otherUserId });

  await updateOfflineSaleStatus(
    { id: syncingId, businessId: "business-1", branchId: "branch-2", userId: "user-1" },
    { status: "syncing" }
  );
  await updateOfflineSaleStatus(
    { id: conflictId, businessId: "business-1", branchId: "branch-3", userId: "user-1" },
    { status: "conflict" }
  );
  await updateOfflineSaleStatus(
    { id: syncedId, businessId: "business-1", branchId: "branch-4", userId: "user-1" },
    { status: "synced", serverSaleId: "server-sale-1", invoiceNumber: "INV-101" }
  );

  const result = await clearOfflineUserCache({ businessId: "business-1", userId: "user-1" });
  assert.deepEqual(result, {
    snapshotsDeleted: 1,
    syncedSalesDeleted: 1,
    unsyncedSalesPreserved: 3
  });

  assert.equal(
    await getOfflineBranchSnapshot({ businessId: "business-1", branchId: "branch-1", userId: "user-1" }),
    undefined
  );
  assert.equal(
    (await getOfflineBranchSnapshot({ businessId: "business-1", branchId: "branch-1", userId: "user-2" })).products[0].id,
    "p2"
  );
  assert.equal(
    (await getOfflineBranchSnapshot({ businessId: "business-2", branchId: "branch-1", userId: "user-1" })).products[0].id,
    "p3"
  );

  assert.equal((await listOfflineSales({ businessId: "business-1", branchId: "branch-1", userId: "user-1" })).length, 1);
  assert.equal((await listOfflineSales({ businessId: "business-1", branchId: "branch-2", userId: "user-1" }))[0].status, "syncing");
  assert.equal((await listOfflineSales({ businessId: "business-1", branchId: "branch-3", userId: "user-1" }))[0].status, "conflict");
  assert.equal((await listOfflineSales({ businessId: "business-1", branchId: "branch-4", userId: "user-1", statuses: ["synced"] })).length, 0);
  assert.equal((await listOfflineSales({ businessId: "business-1", branchId: "branch-1", userId: "user-2" })).length, 1);
});

test("offline cleanup requires both business and user scope", async () => {
  await assert.rejects(() => clearOfflineUserCache({ businessId: "business-1" }));
  await assert.rejects(() => clearOfflineUserCache({ userId: "user-1" }));
});


test("safe logout cleanup preserves unknown future outbox states", async () => {
  await resetDatabase();
  const futureId = "8f14e45f-ea3d-4b4a-9f2d-123456789005";
  await enqueueOfflineSale(saleInput(), { id: futureId });
  await new Promise((resolve, reject) => {
    const request = indexedDB.open("alsyed_business_suite_offline", 2);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("sales_outbox", "readwrite");
      const store = tx.objectStore("sales_outbox");
      const get = store.get(futureId);
      get.onsuccess = () => store.put({ ...get.result, status: "review_required" });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error("Unknown-state setup aborted")); };
    };
    request.onerror = () => reject(request.error);
  });

  assert.equal(await getOfflineOutboxCount({ businessId: "business-1", branchId: "branch-1", userId: "user-1" }), 1);
  assert.equal((await listOfflineSales({ businessId: "business-1", branchId: "branch-1", userId: "user-1" }))[0].status, "review_required");

  const result = await clearOfflineUserCache({ businessId: "business-1", userId: "user-1" });
  assert.deepEqual(result, {
    snapshotsDeleted: 0,
    syncedSalesDeleted: 0,
    unsyncedSalesPreserved: 1
  });

  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("alsyed_business_suite_offline", 2);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const saved = await new Promise((resolve, reject) => {
    const request = db.transaction("sales_outbox", "readonly").objectStore("sales_outbox").get(futureId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  assert.equal(saved.status, "review_required");
});


test("offline stock reservation is atomic across outbox writes and includes earlier pending sales", async () => {
  await resetDatabase();
  await enqueueOfflineSale(saleInput(), {
    id: uuid,
    stockLimits: { "product-1": 3 }
  });
  await assert.rejects(() => enqueueOfflineSale(saleInput(), {
    id: "8f14e45f-ea3d-4b4a-9f2d-123456789001",
    stockLimits: { "product-1": 3 }
  }), /stock reservation limit exceed/i);
  assert.equal(await getOfflineOutboxCount({
    businessId: "business-1", branchId: "branch-1", userId: "user-1"
  }), 1);
});

test("offline stock reservations are isolated by business, branch, and user", async () => {
  await resetDatabase();
  await enqueueOfflineSale(saleInput("branch-1", "user-2"), {
    id: uuid,
    stockLimits: { "product-1": 2 }
  });
  await enqueueOfflineSale(saleInput("branch-1", "user-1"), {
    id: "8f14e45f-ea3d-4b4a-9f2d-123456789002",
    stockLimits: { "product-1": 2 }
  });
  assert.equal(await getOfflineOutboxCount({
    businessId: "business-1", branchId: "branch-1", userId: "user-1"
  }), 1);
  assert.equal(await getOfflineOutboxCount({
    businessId: "business-1", branchId: "branch-1", userId: "user-2"
  }), 1);
});


test("atomic offline reservation aggregates repeated product lines in one checkout", async () => {
  await resetDatabase();
  const duplicated = {
    ...saleInput(),
    items: [
      { productId: "product-1", quantity: 2, unitPrice: 100 },
      { productId: "product-1", quantity: 2, unitPrice: 100 }
    ],
    subtotal: 400,
    discount: 0,
    total: 400
  };
  await assert.rejects(() => enqueueOfflineSale(duplicated, {
    id: uuid,
    stockLimits: { "product-1": 3 }
  }), /stock reservation limit exceed/i);
  assert.equal(await getOfflineOutboxCount({
    businessId: "business-1", branchId: "branch-1", userId: "user-1"
  }), 0);
});


test("simultaneous offline checkouts cannot reserve the same cached stock twice", async () => {
  await resetDatabase();
  const outcomes = await Promise.allSettled([
    enqueueOfflineSale(saleInput(), {
      id: uuid,
      stockLimits: { "product-1": 3 }
    }),
    enqueueOfflineSale(saleInput(), {
      id: "8f14e45f-ea3d-4b4a-9f2d-123456789006",
      stockLimits: { "product-1": 3 }
    })
  ]);
  assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter(result => result.status === "rejected").length, 1);
  assert.equal(await getOfflineOutboxCount({
    businessId: "business-1", branchId: "branch-1", userId: "user-1"
  }), 1);
  const rows = await listOfflineSales({
    businessId: "business-1", branchId: "branch-1", userId: "user-1"
  });
  assert.equal(rows.reduce((sum, row) => sum + row.sale.items[0].quantity, 0), 2);
});
