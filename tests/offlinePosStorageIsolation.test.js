import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {
  saveOfflineBranchSnapshot,
  getOfflineBranchSnapshot,
  getFreshOfflineBranchSnapshot,
  enqueueOfflineSale,
  listOfflineSales
} from "../src/offlinePosStorage.js";

const uuid = suffix => `8f14e45f-ea3d-4b4a-9f2d-123456789${suffix}`;

async function resetDatabase() {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("alsyed_business_suite_offline");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Database reset blocked"));
  });
}

const saleInput = {
  businessId: "business-1",
  branchId: "branch-1",
  userId: "user-1",
  items: [{ productId: "product-1", quantity: 1, unitPrice: 100 }],
  subtotal: 100,
  discount: 0,
  total: 100,
  received: 100,
  paymentMethod: "cash"
};

test("branch snapshots are isolated from caller mutations before and after reads", async () => {
  await resetDatabase();
  const products = [{ id: "product-1", stock: 8, details: { tags: ["gold"] } }];
  const customers = [{ id: "customer-1", name: "Walk-in" }];

  await saveOfflineBranchSnapshot({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1",
    products,
    customers,
    cachedAt: "2026-12-25T10:00:00.000Z"
  });

  products[0].stock = 0;
  products[0].details.tags.push("mutated");
  customers[0].name = "Changed outside storage";

  const firstRead = await getOfflineBranchSnapshot({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1"
  });
  assert.equal(firstRead.products[0].stock, 8);
  assert.deepEqual(firstRead.products[0].details.tags, ["gold"]);
  assert.equal(firstRead.customers[0].name, "Walk-in");

  firstRead.products[0].stock = 1;
  firstRead.customers[0].name = "Changed after read";

  const secondRead = await getOfflineBranchSnapshot({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1"
  });
  assert.equal(secondRead.products[0].stock, 8);
  assert.equal(secondRead.customers[0].name, "Walk-in");
});

test("fresh snapshot reads reject expired and future-dated cache records without deleting them", async () => {
  await resetDatabase();
  const identity = { businessId: "business-1", branchId: "branch-1", userId: "user-1" };
  const now = Date.parse("2026-12-25T12:00:00.000Z");

  await saveOfflineBranchSnapshot({ ...identity, products: [{ id: "product-1" }], cachedAt: "2026-12-25T11:00:00.000Z" });
  const fresh = await getFreshOfflineBranchSnapshot({ ...identity, now });
  assert.equal(fresh.products.length, 1);

  await saveOfflineBranchSnapshot({ ...identity, products: [{ id: "product-2" }], cachedAt: "2026-12-24T11:59:59.000Z" });
  assert.equal(await getFreshOfflineBranchSnapshot({ ...identity, now }), null);

  await saveOfflineBranchSnapshot({ ...identity, products: [{ id: "product-3" }], cachedAt: "2026-12-25T12:00:01.000Z" });
  assert.equal(await getFreshOfflineBranchSnapshot({ ...identity, now }), null);
  const retained = await getOfflineBranchSnapshot(identity);
  assert.equal(retained.products[0].id, "product-3");
});

test("snapshot validation rejects missing identity, non-array data, and invalid cache dates", async () => {
  await resetDatabase();
  const base = {
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1",
    products: [],
    customers: []
  };

  await assert.rejects(() => saveOfflineBranchSnapshot({ ...base, userId: "" }));
  await assert.rejects(() => saveOfflineBranchSnapshot({ ...base, products: {} }));
  await assert.rejects(() => saveOfflineBranchSnapshot({ ...base, customers: null }));
  await assert.rejects(() => saveOfflineBranchSnapshot({ ...base, cachedAt: "not-a-date" }));
  await assert.rejects(() => getOfflineBranchSnapshot({ businessId: "business-1", branchId: "", userId: "user-1" }));
});

test("outbox ordering and explicit status filters remain deterministic", async () => {
  await resetDatabase();
  await enqueueOfflineSale(saleInput, { id: uuid("001"), createdAt: "2026-12-25T10:02:00.000Z" });
  await enqueueOfflineSale(saleInput, { id: uuid("002"), createdAt: "2026-12-25T10:01:00.000Z" });
  await enqueueOfflineSale(saleInput, { id: uuid("003"), createdAt: "2026-12-25T10:03:00.000Z" });

  const all = await listOfflineSales({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1"
  });
  assert.deepEqual(all.map(row => row.id), [uuid("002"), uuid("001"), uuid("003")]);

  const pending = await listOfflineSales({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1",
    statuses: ["pending"]
  });
  assert.equal(pending.length, 3);

  const none = await listOfflineSales({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1",
    statuses: []
  });
  assert.deepEqual(none, []);

  await assert.rejects(() => listOfflineSales({
    businessId: "business-1",
    branchId: "branch-1",
    userId: ""
  }));
});
