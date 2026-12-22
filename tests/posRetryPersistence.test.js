import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sales = await readFile(new URL("../src/Sales.jsx", import.meta.url), "utf8");

test("POS checkout reuses a persistent payload-scoped idempotency key after reload", () => {
  assert.match(sales, /const retryFingerprint = JSON\.stringify\(payload\)/);
  assert.match(sales, /const retryScope = \["pos_sale", session\.businessId, session\.userId, branchId\]\.join\(": "\)/);
  assert.match(sales, /getOrCreatePersistentIdempotencyKey\([\s\S]*?retryScope, retryFingerprint, createCloudIdempotencyKey/);
  assert.match(sales, /idempotencyKey: requestKey/);
  assert.match(sales, /clearPersistentIdempotencyKey\(getRetryStorage\(\), retryScope, retryFingerprint\)/);
});
