import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
    posTaxSettings: { enabled: false, rate: 5, label: "GST", mode: "inclusive" },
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
  assert.deepEqual(snapshot.posTaxSettings, {
    enabled: false, rate: 5, label: "GST", mode: "inclusive"
  });
  assert.deepEqual(snapshot.customers[0], {
    id: "customer-1",
    cloud_id: "customer-1",
    name: "A Customer",
    phone: "03001234567",
    membership: "Gold"
  });
  assert.equal("email" in snapshot.customers[0], false);
  assert.equal("address" in snapshot.customers[0], false);
});

test("invalid POS tax settings prevent a verified offline snapshot write", async () => {
  await resetDatabase();
  const result = await cacheVerifiedOfflinePosSnapshot({
    expectedContext: context,
    currentContext: { ...context },
    branchId: "branch-1",
    products: [{ id: "product-1", name: "Ring", sale: 500, quantity: 4 }],
    customers: [],
    posTaxSettings: { enabled: false, rate: 5, label: "GST", mode: "invalid" }
  });
  assert.deepEqual(result, { saved: false, reason: "tax-settings-invalid" });
  const snapshot = await getFreshOfflineBranchSnapshot({
    businessId: "business-1", branchId: "branch-1", userId: "user-1"
  });
  assert.equal(snapshot, null);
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


test("offline product snapshot stores only the POS catalogue allowlist", async () => {
  await resetDatabase();
  const products = [{
    id: "product-2", cloud_id: "product-2", name: "Gold Ring",
    sale: 12500, sale_price: 12500, quantity: 3,
    code: "R-02", barcode: "89000002", sku: "SKU-02", category: "Rings",
    purchase_price: 9000, purchase: 9000, supplier_id: "supplier-secret",
    wholesale_price: 10000, margin: 3500,
    internal_notes: "private back-office note", created_by: "user-99"
  }];
  const result = await cacheVerifiedOfflinePosSnapshot({
    expectedContext: context, currentContext: { ...context },
    branchId: "branch-1", products, customers: [],
    cachedAt: "2026-12-30T12:00:00.000Z"
  });
  assert.equal(result.saved, true);
  const snapshot = await getFreshOfflineBranchSnapshot({
    businessId: "business-1", branchId: "branch-1", userId: "user-1",
    now: Date.parse("2026-12-30T12:01:00.000Z")
  });
  assert.deepEqual(snapshot.products[0], {
    id: "product-2", cloud_id: "product-2", name: "Gold Ring",
    sale: 12500, quantity: 3, code: "R-02",
    barcode: "89000002", sku: "SKU-02", category: "Rings"
  });
  assert.equal("purchase_price" in snapshot.products[0], false);
  assert.equal("supplier_id" in snapshot.products[0], false);
  assert.equal("wholesale_price" in snapshot.products[0], false);
  assert.equal("internal_notes" in snapshot.products[0], false);
});

test("offline snapshot excludes products with invalid catalogue data", async () => {
  await resetDatabase();
  await cacheVerifiedOfflinePosSnapshot({
    expectedContext: context, currentContext: { ...context },
    branchId: "branch-1",
    products: [
      { id: "valid", name: "Valid item", sale: 10, quantity: 2 },
      { id: "missing-name", sale: 10, quantity: 2 },
      { id: "invalid-price", name: "Bad price", sale: -1, quantity: 2 },
      { id: "invalid-stock", name: "Bad stock", sale: 10, quantity: "unknown" },
      { id: "missing-price", name: "Missing price", quantity: 2 },
      { id: "missing-stock", name: "Missing stock", sale: 10, quantity: null },
      { id: "blank-price", name: "Blank price", sale: "", quantity: 2 }
    ],
    customers: []
  });
  const snapshot = await getFreshOfflineBranchSnapshot({
    businessId: "business-1", branchId: "branch-1", userId: "user-1"
  });
  assert.deepEqual(snapshot.products.map(product => product.id), ["valid"]);
});


test("POS offline snapshot fallback retains the original session outside the cloud-load try block", async () => {
  const source = await readFile(new URL("../src/Sales.jsx", import.meta.url), "utf8");
  const loadingStart = source.indexOf('setCloudStatus("loading")');
  const effectStart = source.indexOf('(async () => {', loadingStart);
  const sessionDeclaration = source.indexOf("const session = getCloudSessionContext();", effectStart);
  const tryStart = source.indexOf("try {", effectStart);
  const fallbackStart = source.indexOf("loadVerifiedOfflinePosSnapshot({", tryStart);
  const expectedContext = source.indexOf("expectedContext: session", fallbackStart);
  assert.ok(loadingStart >= 0 && effectStart > loadingStart);
  assert.ok(sessionDeclaration > effectStart && sessionDeclaration < tryStart,
    "the original session must be captured in the async IIFE scope, before try/catch");
  assert.ok(fallbackStart > tryStart && expectedContext > fallbackStart,
    "offline fallback must compare against the original pre-request session");
  assert.match(source, /OFFLINE_POS_CHECKOUT_ENABLED[\s\S]*Offline sale queue is available/,
    "offline fallback messaging must reflect the actual feature flag");
  assert.match(source, /snapshot\.posTaxSettings[\s\S]*setBusinessTaxSettings\(/,
    "offline fallback must restore the cached tax settings used for displayed totals");
  assert.match(source, /setBusinessTaxSettingsVerified\(true\)/,
    "cached tax settings must be marked verified before offline checkout");
});


test("offline POS status and recovery guidance match automatic replay behavior", async () => {
  const source = await readFile(new URL("../src/Sales.jsx", import.meta.url), "utf8");
  assert.match(source, /OFFLINE_POS_CHECKOUT_ENABLED \? "Offline sale queue is enabled/,
    "offline status banner must reflect the actual checkout feature flag");
  assert.match(source, /Automatic replay starts after reconnect; records remain until the server confirms them/,
    "enabled recovery guidance must describe replay after reconnect");
  assert.match(source, /Automatic replay is currently disabled pending server rollout and shop acceptance/,
    "disabled recovery guidance must not promise automatic replay");
});
