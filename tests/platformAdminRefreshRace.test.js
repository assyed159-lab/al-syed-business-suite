import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/PlatformAdmin.jsx", import.meta.url), "utf8");

test("platform shop directory refresh ignores stale responses and invalidates on unmount", () => {
  assert.match(source, /const businessLoadSequence = useRef\(0\)/);
  assert.match(source, /const requestId = \+\+businessLoadSequence\.current/);
  assert.match(source, /if \(requestId !== businessLoadSequence\.current\) return false;/);
  assert.match(source, /businessLoadSequence\.current \+= 1;/);
});

test("device license list is isolated to the selected shop and latest request", () => {
  assert.match(source, /const deviceLoadSequence = useRef\(0\)/);
  assert.match(source, /const requestId = \+\+deviceLoadSequence\.current/);
  assert.match(source, /if \(requestId !== deviceLoadSequence\.current\) return false;/);
  assert.match(source, /key=\{selectedBusinessId\}/);
  assert.match(source, /setDevices\(\[\]\);[\s\S]{0,80}setError\(""/);
});


test("uncertain manual payment approval retries the exact frozen request payload", () => {
  assert.match(source, /const \[paymentRequestPayload, setPaymentRequestPayload\] = useState\(null\)/);
  assert.match(source, /const requestPayload = paymentRequestPayload \|\| \{/);
  assert.match(source, /approvePlatformSubscriptionPayment\(\{ requestId, \.\.\.requestPayload \}\)/);
  assert.match(source, /disabled=\{Boolean\(paymentRequestId\) \|\| paymentBusy\}/);
  assert.match(source, /setPaymentRequestPayload\(null\)/);
});
