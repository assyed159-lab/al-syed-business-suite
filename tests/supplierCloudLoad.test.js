import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/Suppliers.jsx", import.meta.url), "utf8");

test("supplier workspace ignores stale overlapping refresh responses", () => {
  assert.match(source, /const supplierLoadSequence = useRef\(0\)/);
  assert.match(source, /const requestId = \+\+supplierLoadSequence\.current/);
  assert.match(source, /if \(requestId !== supplierLoadSequence\.current\) return false;/);
  assert.match(source, /supplierLoadSequence\.current \+= 1;/);
});

test("supplier payment refresh uses the same latest-request guard", () => {
  assert.match(source, /const refreshed = await loadCloud\(\)/);
  assert.match(source, /const loadCloud = async \(\) => \{\s*const requestId = \+\+supplierLoadSequence\.current/);
});
