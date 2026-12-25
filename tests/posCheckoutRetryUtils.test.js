import test from "node:test";
import assert from "node:assert/strict";
import { createPosCheckoutSnapshot, matchesPosCheckoutSnapshot } from "../src/posCheckoutRetryUtils.js";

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
