import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const customers = await readFile(new URL("../src/Customers.jsx", import.meta.url), "utf8");

test("customer profile and invoice payment retries persist by complete payload", () => {
  assert.match(customers, /\["customer_profile", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(customers, /getOrCreatePersistentIdempotencyKey\([\s\S]*?retryScope, fingerprint, createCloudIdempotencyKey/);
  assert.match(customers, /clearPersistentIdempotencyKey\(getRetryStorage\(\), retryScope, fingerprint\)/);
  assert.match(customers, /const paymentFingerprint = JSON\.stringify\(paymentPayload\)/);
  assert.match(customers, /\["customer_payment", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(customers, /clearPersistentIdempotencyKey\(getRetryStorage\(\), paymentScope, paymentFingerprint\)/);
});

test("store credit issue and redemption retain retry keys until refresh succeeds", () => {
  assert.match(customers, /\["store_credit_issue", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(customers, /\["store_credit_redeem", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(customers, /clearPersistentIdempotencyKey\(getRetryStorage\(\), creditScope, fingerprint\)/);
});
