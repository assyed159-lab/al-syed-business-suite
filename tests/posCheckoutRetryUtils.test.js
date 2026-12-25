import test from "node:test";
import assert from "node:assert/strict";
import { createPosCheckoutSnapshot, matchesPosCheckoutSnapshot, persistPosCheckoutSnapshot, restorePosCheckoutSnapshot, clearPosCheckoutSnapshot } from "../src/posCheckoutRetryUtils.js";

test("checkout snapshot preserves the exact submitted payload after caller edits", () => {
  const payload = { branch_id: "b1", received: 2000, items: [{ product_id: "p1", quantity: 1 }] };
  const snapshot = createPosCheckoutSnapshot(payload, "request-1");
  payload.received = 500;
  payload.items[0].quantity = 4;
  assert.equal(snapshot.idempotencyKey, "request-1");
  assert.deepEqual(snapshot.payload, {
    branch_id: "b1", received: 2000, items: [{ product_id: "p1", quantity: 1 }]
  });
});

test("snapshot matcher distinguishes a changed draft from the original request", () => {
  const payload = { received: 2000, items: [{ product_id: "p1", quantity: 1 }] };
  const snapshot = createPosCheckoutSnapshot(payload, "request-2");
  assert.equal(matchesPosCheckoutSnapshot(payload, snapshot), true);
  assert.equal(matchesPosCheckoutSnapshot({ ...payload, received: 1500 }, snapshot), false);
});

test("snapshot creation rejects missing or malformed idempotency keys", () => {
  assert.throws(() => createPosCheckoutSnapshot({}, ""), /idempotency key/i);
  assert.throws(() => createPosCheckoutSnapshot(null, "request-3"), /payload/i);
});

test("pending checkout survives reload and is scoped to its owner business", () => {
  const values = new Map();
  const storage = {
    setItem: (key, value) => values.set(key, value),
    getItem: key => values.get(key) ?? null,
    removeItem: key => values.delete(key)
  };
  const context = { businessId: "business-1", userId: "user-1" };
  const snapshot = createPosCheckoutSnapshot({
    branch_id: "branch-1", received: 2000, items: [{ product_id: "p1", quantity: 1 }]
  }, "request-reload");
  persistPosCheckoutSnapshot(storage, context, snapshot);
  assert.deepEqual(restorePosCheckoutSnapshot(storage, context), snapshot);
  assert.equal(restorePosCheckoutSnapshot(storage, { businessId: "business-2", userId: "user-1" }), null);
  clearPosCheckoutSnapshot(storage, context);
  assert.equal(restorePosCheckoutSnapshot(storage, context), null);
});

test("corrupt pending checkout recovery data is ignored safely", () => {
  const storage = {
    getItem: () => "{broken",
    setItem: () => {},
    removeItem: () => {}
  };
  assert.equal(restorePosCheckoutSnapshot(storage, { businessId: "b", userId: "u" }), null);
});
