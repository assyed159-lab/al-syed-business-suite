import test from "node:test";
import assert from "node:assert/strict";
import { validateCloudTransactionInput } from "../src/cloudTransactionUtils.js";

const valid = {
  branchId: "123e4567-e89b-42d3-a456-426614174000",
  idempotencyKey: "123e4567-e89b-42d3-a456-426614174001",
  payload: { lines: [{ product_id: "p1", quantity: 1 }] },
  session: {
    access_token: "access-token",
    business_id: "business-1",
    user: { id: "user-1" },
    offline: false
  }
};

test("accepts a valid online cloud transaction request", () => {
  assert.equal(validateCloudTransactionInput(valid), true);
});

test("rejects malformed branch and idempotency UUIDs", () => {
  assert.throws(() => validateCloudTransactionInput({ ...valid, branchId: "branch-1" }), /valid branch/);
  assert.throws(() => validateCloudTransactionInput({ ...valid, idempotencyKey: "retry-1" }), /retry key/);
});

test("rejects missing, array, or null payloads", () => {
  for (const payload of [null, [], undefined, "sale"]) {
    assert.throws(() => validateCloudTransactionInput({ ...valid, payload }), /payload/);
  }
});

test("rejects missing authentication or business identity", () => {
  for (const session of [null, {}, { ...valid.session, access_token: "" }, { ...valid.session, business_id: "" }, { ...valid.session, user: null }]) {
    assert.throws(() => validateCloudTransactionInput({ ...valid, session }), /online Supabase login/);
  }
});

test("rejects cached offline sessions even when a token is present", () => {
  assert.throws(() => validateCloudTransactionInput({
    ...valid,
    session: { ...valid.session, offline: true }
  }), /online Supabase login/);
});
