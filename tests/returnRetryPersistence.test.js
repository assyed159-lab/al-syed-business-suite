import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const returns = await readFile(new URL("../src/Returns.jsx", import.meta.url), "utf8");

test("sales returns, exchanges and refund confirmations reuse persistent payload-scoped keys", () => {
  assert.match(returns, /\["sales_return", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(returns, /\["sales_exchange", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(returns, /\["sales_return_refund", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(returns, /getOrCreatePersistentIdempotencyKey\([\s\S]*?retryScope, fingerprint, createCloudIdempotencyKey/);
  assert.match(returns, /clearPersistentIdempotencyKey\(getRetryStorage\(\), retryScope, fingerprint\)/);
});
