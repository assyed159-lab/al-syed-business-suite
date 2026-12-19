import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
let failWrites = false;

const storageMock = {
  getItem(key) {
    return store.has(key) ? store.get(key) : null;
  },
  setItem(key, value) {
    if (failWrites) throw new Error("Simulated storage quota error");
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
  getLocalRecoveryJournal
} = await import("../src/storage.js");

test.beforeEach(() => {
  store.clear();
  failWrites = false;
});

test("saveData and getData round-trip business records", () => {
  const products = [{ id: "p1", name: "Ring", price: 1200 }];
  assert.equal(saveData("products", products), true);
  assert.deepEqual(getData("products"), products);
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

test("legacy records are adopted only by the designated default branch", () => {
  assert.equal(saveData("customers", [{ id: "legacy-customer" }]), true);
  assert.deepEqual(getBranchData("customers", "main", [], true), [{ id: "legacy-customer" }]);
  assert.deepEqual(getBranchData("customers", "other", []), []);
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
