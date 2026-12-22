import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const expenses = await readFile(new URL("../src/Expenses.jsx", import.meta.url), "utf8");

test("expense retries persist by full payload and clear only after history refresh", () => {
  assert.match(expenses, /const retryFingerprint = JSON\.stringify\(payload\)/);
  assert.match(expenses, /\["expense", session\.businessId, session\.userId, branchId\]\.join\(":"\)/);
  assert.match(expenses, /getOrCreatePersistentIdempotencyKey\([\s\S]*?retryScope, retryFingerprint, createCloudIdempotencyKey/);
  assert.match(expenses, /idempotencyKey: requestKey/);
  assert.match(expenses, /clearPersistentIdempotencyKey\(getRetryStorage\(\), retryScope, retryFingerprint\)/);
});
