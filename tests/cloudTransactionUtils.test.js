import test from "node:test";
import assert from "node:assert/strict";
import { validateCloudTransactionInput, createCloudIdempotencyKey } from "../src/cloudTransactionUtils.js";

const valid = {
  businessId: "123e4567-e89b-42d3-a456-426614174002",
  idempotencyKey: "123e4567-e89b-42d3-a456-426614174001",
  payload: { lines: [{ product_id: "p1", quantity: 1 }] },
  session: {
    access_token: "access-token",
    business_id: "123e4567-e89b-42d3-a456-426614174002",
    user: { id: "user-1" },
    offline: false
  }
};

test("accepts a valid online cloud transaction request", () => {
  assert.equal(validateCloudTransactionInput(valid), true);
});

test("rejects malformed business and idempotency UUIDs", () => {
  assert.throws(() => validateCloudTransactionInput({ ...valid, businessId: "business-1" }), /valid business/);
  assert.throws(() => validateCloudTransactionInput({ ...valid, idempotencyKey: "retry-1" }), /retry key/);
});

test("rejects missing, array, or null payloads", () => {
  for (const payload of [null, [], undefined, "sale"]) {
    assert.throws(() => validateCloudTransactionInput({ ...valid, payload }), /payload/);
  }
});

test("rejects a business ID that does not match the signed-in business", () => {
  assert.throws(() => validateCloudTransactionInput({
    ...valid,
    businessId: "123e4567-e89b-42d3-a456-426614174099"
  }), /match nahi karta/);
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

test("creates a UUID idempotency key using the secure browser API", () => {
  const key = createCloudIdempotencyKey({
    randomUUID: () => "123e4567-e89b-42d3-a456-426614174099"
  });
  assert.equal(key, "123e4567-e89b-42d3-a456-426614174099");
});

test("creates a valid v4 UUID when only getRandomValues is available", () => {
  const key = createCloudIdempotencyKey({
    getRandomValues(bytes) {
      bytes.fill(7);
      return bytes;
    }
  });
  assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
});

test("does not fall back to insecure random values", () => {
  assert.throws(() => createCloudIdempotencyKey({}), /Secure transaction key/);
});
