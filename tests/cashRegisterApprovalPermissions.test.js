import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = readFileSync(
  fileURLToPath(new URL("../src/CashRegister.jsx", import.meta.url)),
  "utf8"
);

test("cash movement review controls require explicit branch approval or rejection grants", () => {
  assert.match(source, /const canApprove = isAdmin \\|\\| branchPermissions\\.cash_register\\?\\.approve === true;/);
  assert.match(source, /const canReject = isAdmin \\|\\| branchPermissions\\.cash_register\\?\\.reject === true;/);
  assert.match(source, /status === "approved" && !canApprove/);
  assert.match(source, /status === "rejected" && !canReject/);
});
