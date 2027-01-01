import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/Invoices.jsx", import.meta.url), "utf8");

test("invoice sales, returns, exchanges and store-credit refreshes ignore stale requests", () => {
  assert.match(source, /const salesLoadSequence = useRef\(0\)/);
  assert.match(source, /const requestId = \+\+salesLoadSequence\.current/);
  assert.match(source, /if \(requestId !== salesLoadSequence\.current\) return;/);
  assert.match(source, /catch \(error\) \{\s*if \(requestId !== salesLoadSequence\.current\) return;/);
});

test("invoice business settings refreshes ignore stale responses", () => {
  assert.match(source, /const settingsLoadSequence = useRef\(0\)/);
  assert.match(source, /const requestId = \+\+settingsLoadSequence\.current/);
  assert.match(source, /if \(requestId !== settingsLoadSequence\.current\) return;/);
});

test("invoice workspace cleanup invalidates pending refresh requests", () => {
  assert.match(source, /salesLoadSequence\.current \+= 1;\s*settingsLoadSequence\.current \+= 1;/);
});
