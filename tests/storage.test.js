import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
let failWrites = false;
let failReads = false;
let writeCount = 0;
let failOnWriteNumber = 0;

const storageMock = {
  getItem(key) {
    if (failReads) throw new Error("Simulated storage read error");
    return store.has(key) ? store.get(key) : null;
  },
  setItem(key, value) {
    writeCount += 1;
    if (failWrites || writeCount === failOnWriteNumber) {
      throw new Error("Simulated storage quota error");
    }
    store.set(String(key), String(value));
  },
  removeItem(key) {
    store.delete(key);
  },
  clear() {
    store.clear();
  }
};

globalThis.localStorage = new Proxy(storageMock, {
  ownKeys(target) {
    return [...new Set([...Reflect.ownKeys(target), ...store.keys()])];
  },
  getOwnPropertyDescriptor(target, property) {
    if (store.has(property)) {
      return { configurable: true, enumerable: true, writable: true, value: store.get(property) };
    }
    return Reflect.getOwnPropertyDescriptor(target, property);
  }
});

const {
  saveData,
  getData,
  deleteData,
  clearBusinessData,
  getBranchData,
  saveBranchData,
  saveBranchDataBatch,
  getLocalRecoveryJournal
} = await import("../src/storage.js");

test.beforeEach(() => {
  store.clear();
  failWrites = false;
  failReads = false;
  writeCount = 0;
  failOnWriteNumber = 0;
});

test("saveData and getData round-trip business records", () => {
  const products = [{ id: "p1", name: "Ring", price: 1200 }];
  assert.equal(saveData("products", products), true);
  assert.deepEqual(getData("products"), products);
});

test("saveData rejects values that JSON cannot serialize", () => {
  assert.equal(saveData("products", undefined), false);
  assert.equal(store.has("alsyed_suite_products"), false);
});

test("saveBranchData rejects values that JSON cannot serialize", () => {
  assert.equal(saveBranchData("products", "branch-a", undefined), false);
  assert.equal(store.has("alsyed_suite_branch_branch-a_products"), false);
});

test("getData returns the supplied fallback for missing or malformed records", () => {
  assert.deepEqual(getData("missing", ["fallback"]), ["fallback"]);
  store.set("alsyed_suite_broken", "{");
  assert.deepEqual(getData("broken", ["safe"]), ["safe"]);
});

test("branch records remain isolated between branches", () => {
  assert.equal(saveBranchData("products", "branch-a", [{ id: "a" }]), true);
  assert.equal(saveBranchData("products", "branch-b", [{ id: "b" }]), true);
  assert.deepEqual(getBranchData("products", "branch-a"), [{ id: "a" }]);
  assert.deepEqual(getBranchData("products", "branch-b"), [{ id: "b" }]);
});

test("branch storage fails closed when a branch identity is missing", () => {
  const legacy = [{ id: "unscoped" }];
  assert.equal(saveData("products", legacy), true);
  assert.deepEqual(getBranchData("products", "", []), []);
  assert.equal(saveBranchData("products", "", [{ id: "must-not-save" }]), false);
  assert.deepEqual(getData("products"), legacy);

  const batch = saveBranchDataBatch([
    { key: "products", data: [{ id: "must-not-save" }] }
  ]);
  assert.equal(batch.success, false);
  assert.match(batch.error, /verified branch ID/);
  assert.deepEqual(getData("products"), legacy);
});

test("unscoped legacy records are never auto-assigned to a branch", () => {
  const legacyCustomers = [{ id: "legacy-customer" }];
  assert.equal(saveData("customers", legacyCustomers), true);

  assert.deepEqual(getBranchData("customers", "main", [], true), []);
  assert.deepEqual(getBranchData("customers", "other", []), []);

  // The original legacy record remains available for an owner-reviewed recovery.
  assert.deepEqual(getData("customers"), legacyCustomers);
  assert.equal(store.has("alsyed_suite_branch_main_customers"), false);
  assert.equal(store.has("alsyed_suite_branch_other_customers"), false);
});

test("business cleanup preserves account/session and recovery journal keys", () => {
  store.set("alsyed_suite_users", "users");
  store.set("alsyed_suite_session", "session");
  store.set("alsyed_suite_supabase_session", "supabase-session");
  store.set("alsyed_suite_local_recovery_journal", "[]");
  store.set("alsyed_suite_products", "[]");
  store.set("unrelated_key", "keep");
  assert.equal(deleteData("users"), false);
  assert.equal(clearBusinessData(), 1);
  assert.equal(store.get("alsyed_suite_users"), "users");
  assert.equal(store.get("alsyed_suite_session"), "session");
  assert.equal(store.get("alsyed_suite_supabase_session"), "supabase-session");
  assert.equal(store.get("alsyed_suite_local_recovery_journal"), "[]");
  assert.equal(store.has("alsyed_suite_products"), false);
  assert.equal(store.get("unrelated_key"), "keep");
});

test("recovery journal is bounded to the latest 100 changes", () => {
  for (let i = 0; i < 105; i += 1) {
    assert.equal(saveData("counter", { value: i }), true);
  }
  const journal = getLocalRecoveryJournal();
  assert.equal(journal.length, 100);
  assert.equal(journal.at(-1).key, "counter");
});

test("a storage write failure is reported without claiming a save", () => {
  failWrites = true;
  assert.equal(saveData("products", [{ id: "never-saved" }]), false);
  assert.deepEqual(getData("products", []), []);
});

test("batch save writes related branch records together", () => {
  const result = saveBranchDataBatch([
    { key: "products", data: [{ id: "p1", quantity: 4 }] },
    { key: "sales", data: [{ id: "INV-1" }] }
  ], "branch-a");

  assert.deepEqual(result, { success: true, rollbackSucceeded: true, error: "" });
  assert.deepEqual(getBranchData("products", "branch-a"), [{ id: "p1", quantity: 4 }]);
  assert.deepEqual(getBranchData("sales", "branch-a"), [{ id: "INV-1" }]);
});

test("batch save restores earlier records when a later write fails", () => {
  saveBranchData("products", "branch-a", [{ id: "p1", quantity: 9 }]);
  saveBranchData("sales", "branch-a", [{ id: "old-sale" }]);
  writeCount = 0;
  failOnWriteNumber = 2;

  const result = saveBranchDataBatch([
    { key: "products", data: [{ id: "p1", quantity: 3 }] },
    { key: "sales", data: [{ id: "new-sale" }] }
  ], "branch-a");

  assert.equal(result.success, false);
  assert.equal(result.rollbackSucceeded, true);
  assert.deepEqual(getBranchData("products", "branch-a"), [{ id: "p1", quantity: 9 }]);
  assert.deepEqual(getBranchData("sales", "branch-a"), [{ id: "old-sale" }]);
});


test("batch save refuses branch-scoped writes to protected account keys", () => {
  const result = saveBranchDataBatch([
    { key: "users", data: [{ id: "not-allowed" }] }
  ], "branch-a");

  assert.equal(result.success, false);
  assert.match(result.error, /Protected account data/);
  assert.equal(store.has("alsyed_suite_branch_branch-a_users"), false);
});

test("batch save stops safely when existing record snapshots cannot be read", () => {
  failReads = true;
  const result = saveBranchDataBatch([
    { key: "products", data: [{ id: "p1" }] },
    { key: "sales", data: [{ id: "s1" }] }
  ], "branch-a");

  assert.equal(result.success, false);
  assert.equal(result.rollbackSucceeded, true);
  assert.match(result.error, /Simulated storage read error/);
  assert.equal(store.size, 0);
});


test("batch save rejects values that cannot be serialized as JSON", () => {
  const result = saveBranchDataBatch([
    { key: "products", data: undefined }
  ], "branch-a");

  assert.equal(result.success, false);
  assert.match(result.error, /valid JSON/);
  assert.equal(store.size, 0);
});

test("batch save normalizes record keys before duplicate checks", () => {
  const result = saveBranchDataBatch([
    { key: "products", data: [{ id: "p1" }] },
    { key: " products ", data: [{ id: "p2" }] }
  ], "branch-a");

  assert.equal(result.success, false);
  assert.match(result.error, /same record twice/);
  assert.equal(store.size, 0);
});

test("batch save rejects duplicate keys before changing any record", () => {
  saveBranchData("products", "branch-a", [{ id: "p1" }]);
  const result = saveBranchDataBatch([
    { key: "products", data: [{ id: "p2" }] },
    { key: "products", data: [{ id: "p3" }] }
  ], "branch-a");

  assert.equal(result.success, false);
  assert.deepEqual(getBranchData("products", "branch-a"), [{ id: "p1" }]);
});


test("business cleanup preserves device-local branch, invoice and license identity", () => {
  store.set("alsyed_suite_products", "[]");
  store.set("alsyed_suite_branch_branch-a_products", "[]");
  store.set("alsyed_suite_selected_branch", "branch-a");
  store.set("alsyed_suite_invoice_settings", '{"paper":"thermal"}');
  store.set("alsyed_suite_device_business-a", "device-identity");
  store.set("alsyed_suite_business_settings_business-a", '{"currency":"PKR"}');

  assert.equal(clearBusinessData(), 3);
  assert.equal(store.has("alsyed_suite_products"), false);
  assert.equal(store.has("alsyed_suite_branch_branch-a_products"), false);
  assert.equal(store.has("alsyed_suite_business_settings_business-a"), false);
  assert.equal(store.get("alsyed_suite_selected_branch"), "branch-a");
  assert.equal(store.get("alsyed_suite_invoice_settings"), '{"paper":"thermal"}');
  assert.equal(store.get("alsyed_suite_device_business-a"), "device-identity");
});
