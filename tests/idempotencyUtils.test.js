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
  const first = getOrCreatePersistentIdempotencyKey(storage, "cash_request:business:user:branch", "[payload]", () => firstKey, 1000);
  const afterReload = getOrCreatePersistentIdempotencyKey(storage, "cash_request:business:user:branch", "[payload]", () => secondKey, 2000);
  assert.equal(first, firstKey);
  assert.equal(afterReload, firstKey);
});

test("different operation scopes and payloads never share a stored retry key", () => {
  const storage = createStorage();
  const cashRequest = getOrCreatePersistentIdempotencyKey(storage, "cash_request:business:user:branch", "[same]", () => firstKey, 1000);
  const openingBalance = getOrCreatePersistentIdempotencyKey(storage, "cash_opening:business:user:branch", "[same]", () => secondKey, 1000);
  assert.notEqual(cashRequest, openingBalance);
  assert.equal(storage.keys().length, 2);
});

test("successful completion clears the stored key so a later intentional transaction is new", () => {
  const storage = createStorage();
  const scope = "cash_request:business:user:branch";
  const payload = "[same]";
  getOrCreatePersistentIdempotencyKey(storage, scope, payload, () => firstKey, 1000);
  clearPersistentIdempotencyKey(storage, scope, payload);
  const next = getOrCreatePersistentIdempotencyKey(storage, scope, payload, () => secondKey, 2000);
  assert.equal(next, secondKey);
});

test("expired or malformed retry records are replaced safely", () => {
  const storage = createStorage();
  const scope = "cash_opening:business:user:branch";
  const payload = "[same]";
  getOrCreatePersistentIdempotencyKey(storage, scope, payload, () => firstKey, 1000);
  const expired = getOrCreatePersistentIdempotencyKey(storage, scope, payload, () => secondKey, 1000 + 24 * 60 * 60 * 1000 + 1);
  assert.equal(expired, secondKey);
});
