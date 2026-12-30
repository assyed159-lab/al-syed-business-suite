import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { cacheVerifiedOfflinePosSnapshot } from "../src/offlinePosSnapshotSync.js";
import { getFreshOfflineBranchSnapshot } from "../src/offlinePosStorage.js";

async function resetDatabase() {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("alsyed_business_suite_offline");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Database reset blocked"));
  });
}

const context = { businessId: "business-1", userId: "user-1", online: true };

test("verified online POS data is cached with branch and user scope", async () => {
  await resetDatabase();
  const products = [{ id: "product-1", name: "Ring", sale: 500, quantity: 4 }];
  const customers = [{ id: "customer-1", name: "A Customer", phone: "03001234567", email: "private@example.com", address: "Private address", membership: "Gold" }];
  const result = await cacheVerifiedOfflinePosSnapshot({
    expectedContext: context,
    currentContext: { ...context },
    branchId: "branch-1",
    products,
    customers,
    posTaxSettings: { enabled: false, rate: 0, label: "GST", mode: "exclusive" },
    cachedAt: "2026-12-25T12:00:00.000Z"
  });

  assert.equal(result.saved, true);
  const snapshot = await getFreshOfflineBranchSnapshot({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1",
    now: Date.parse("2026-12-25T12:01:00.000Z")
  });
  assert.equal(snapshot.products[0].id, "product-1");
  assert.deepEqual(snapshot.customers[0], {
    id: "customer-1",
    cloud_id: "customer-1",
    name: "A Customer",
    phone: "03001234567",
    membership: "Gold"
  });
  assert.equal("email" in snapshot.customers[0], false);
  assert.equal("address" in snapshot.customers[0], false);
  assert.deepEqual(snapshot.posTaxSettings, { enabled: false, rate: 0, label: "GST", mode: "exclusive" });
});

test("business, user, or online-session changes prevent snapshot writes", async () => {
  await resetDatabase();
  const base = {
    expectedContext: context,
    branchId: "branch-1",
    products: [{ id: "product-1" }],
    customers: []
  };

  const businessChanged = await cacheVerifiedOfflinePosSnapshot({
    ...base,
    currentContext: { ...context, businessId: "business-2" }
  });
  assert.equal(businessChanged.saved, false);

  const userChanged = await cacheVerifiedOfflinePosSnapshot({
    ...base,
    currentContext: { ...context, userId: "user-2" }
  });
  assert.equal(userChanged.saved, false);

  const offline = await cacheVerifiedOfflinePosSnapshot({
    ...base,
    currentContext: { ...context, online: false }
  });
  assert.equal(offline.saved, false);

  const missingBranch = await cacheVerifiedOfflinePosSnapshot({
    ...base,
    branchId: "",
    currentContext: { ...context }
  });
  assert.equal(missingBranch.saved, false);

  const snapshot = await getFreshOfflineBranchSnapshot({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1"
  });
  assert.equal(snapshot, null);
});

test("fresh offline POS snapshot reader requires offline network and matching identity", async () => {
  const { saveOfflineBranchSnapshot } = await import("../src/offlinePosStorage.js");
  const { loadVerifiedOfflinePosSnapshot } = await import("../src/offlinePosSnapshotSync.js");
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("alsyed_business_suite_offline");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Database reset blocked"));
  });
  const cachedAt = "2026-12-25T00:00:00.000Z";
  await saveOfflineBranchSnapshot({
    businessId: "business-1",
    branchId: "branch-1",
    userId: "user-1",
    products: [{ id: "product-1", sale: 100, quantity: 4 }],
    customers: [{ id: "customer-1", name: "Walk-in" }],
    cachedAt
  });
  const expectedContext = { businessId: "business-1", userId: "user-1", online: true };
  const sameContext = { businessId: "business-1", userId: "user-1", online: false };

  const fresh = await loadVerifiedOfflinePosSnapshot({
    expectedContext,
    currentContext: sameContext,
    branchId: "branch-1",
    networkOnline: false,
    now: Date.parse("2026-12-25T01:00:00.000Z")
  });
  assert.equal(fresh.products[0].id, "product-1");

  assert.equal(await loadVerifiedOfflinePosSnapshot({
    expectedContext, currentContext: sameContext, branchId: "branch-1", networkOnline: true
  }), null);
  assert.equal(await loadVerifiedOfflinePosSnapshot({
    expectedContext, currentContext: { ...sameContext, userId: "user-2" },
    branchId: "branch-1", networkOnline: false
  }), null);
  assert.equal(await loadVerifiedOfflinePosSnapshot({
    expectedContext, currentContext: sameContext, branchId: "branch-2", networkOnline: false
  }), null);
  assert.equal(await loadVerifiedOfflinePosSnapshot({
    expectedContext, currentContext: sameContext, branchId: "branch-1",
    networkOnline: false, now: Date.parse("2026-12-27T00:00:00.000Z")
  }), null);
});
