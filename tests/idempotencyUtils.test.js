import test from "node:test";
import assert from "node:assert/strict";
import {
  getOrCreatePersistentIdempotencyKey,
  clearPersistentIdempotencyKey
} from "../src/idempotencyUtils.js";

const firstKey = "11111111-1111-4111-8111-111111111111";
const secondKey = "22222222-2222-4222-8222-222222222222";

function createStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
    keys() { return [...values.keys()]; },
    values
  };
}

test("same cash payload reuses its retry key after a page reload", () => {
  const storage = createStorage();
  const first = getOrCreatePersistentIdempotencyKey(storage, "cash_request:business:user:branch", "[payload]", () => firstKey);
  const afterReload = getOrCreatePersistentIdempotencyKey(storage, "cash_request:business:user:branch", "[payload]", () => secondKey);
  assert.equal(first, firstKey);
  assert.equal(afterReload, firstKey);
});

test("different operation scopes and payloads never share a stored retry key", () => {
  const storage = createStorage();
  const cashRequest = getOrCreatePersistentIdempotencyKey(storage, "cash_request:business:user:branch", "[same]", () => firstKey);
  const openingBalance = getOrCreatePersistentIdempotencyKey(storage, "cash_opening:business:user:branch", "[same]", () => secondKey);
  assert.notEqual(cashRequest, openingBalance);
  assert.equal(storage.keys().length, 2);
});

test("successful completion clears the stored key so a later intentional transaction is new", () => {
  const storage = createStorage();
  const scope = "cash_request:business:user:branch";
  const payload = "[same]";
  getOrCreatePersistentIdempotencyKey(storage, scope, payload, () => firstKey);
  clearPersistentIdempotencyKey(storage, scope, payload);
  const next = getOrCreatePersistentIdempotencyKey(storage, scope, payload, () => secondKey);
  assert.equal(next, secondKey);
});

test("retry key remains available until the server confirms success", () => {
  const storage = createStorage();
  const scope = "cash_opening:business:user:branch";
  const payload = "[same]";
  getOrCreatePersistentIdempotencyKey(storage, scope, payload, () => firstKey);
  const savedKey = storage.keys()[0];
  assert.ok(savedKey.startsWith("alsyed_suite_idempotency_v1:"));
  assert.equal(storage.values.get(savedKey), JSON.stringify({ key: firstKey }));
  const afterReload = getOrCreatePersistentIdempotencyKey(storage, scope, payload, () => secondKey);
  assert.equal(afterReload, firstKey);
});

test("changed payload gets a distinct key and raw form data is not persisted", () => {
  const storage = createStorage();
  const scope = "cash_request:business:user:branch";
  const original = getOrCreatePersistentIdempotencyKey(storage, scope, "[500, confidential note]", () => firstKey);
  const changed = getOrCreatePersistentIdempotencyKey(storage, scope, "[500, corrected note]", () => secondKey);
  assert.notEqual(original, changed);
  const persisted = [...storage.values.values()].join(" ");
  assert.doesNotMatch(persisted, /confidential note|corrected note/);
});
