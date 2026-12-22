import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const purchases = await readFile(new URL("../src/Purchases.jsx", import.meta.url), "utf8");

test("purchase and supplier payment retries persist by full payload and clear only after refresh", () => {
  assert.match(purchases, /const retryFingerprint = JSON\.stringify\(payload\)/);
  assert.match(purchases, /\["purchase", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(purchases, /getOrCreatePersistentIdempotencyKey\([\s\S]*?retryScope, retryFingerprint, createCloudIdempotencyKey/);
  assert.match(purchases, /clearPersistentIdempotencyKey\(getRetryStorage\(\), retryScope, retryFingerprint\)/);
  assert.match(purchases, /const paymentFingerprint = JSON\.stringify\(paymentPayload\)/);
  assert.match(purchases, /\["supplier_payment", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(purchases, /getOrCreatePersistentIdempotencyKey\([\s\S]*?paymentScope, paymentFingerprint, createCloudIdempotencyKey/);
  assert.match(purchases, /clearPersistentIdempotencyKey\(getRetryStorage\(\), paymentScope, paymentFingerprint\)/);
});
