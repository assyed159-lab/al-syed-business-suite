import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = readFileSync(
  fileURLToPath(new URL("../src/CashRegister.jsx", import.meta.url)),
  "utf8"
);

test("cash movement review controls are visible only to business admins", () => {
  assert.match(source, /const canApprove = isAdmin;/);
  assert.match(source, /const canReject = isAdmin;/);
  assert.doesNotMatch(source, /canApprove\s*=\s*isAdmin\s*\|\|/);
  assert.doesNotMatch(source, /canReject\s*=\s*isAdmin\s*\|\|/);
});
