import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/PlatformAdmin.jsx", import.meta.url), "utf8");
const clientSource = readFileSync(new URL("../src/supabase.js", import.meta.url), "utf8");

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
  assert.match(source, /const \[paymentRequestPayload, setPaymentRequestPayload\] = useState\(restoredPayment\?\.payload \|\| null\)/);
  assert.match(source, /const requestPayload = paymentRequestPayload \|\| \{/);
  assert.match(source, /approvePlatformSubscriptionPayment\(\{ requestId, \.\.\.requestPayload \}\)/);
  assert.match(source, /disabled=\{Boolean\(paymentRequestId\) \|\| paymentBusy\}/);
  assert.match(source, /setPaymentRequestPayload\(null\)/);
});

test("uncertain payment approval survives a page reload only for the same platform admin", () => {
  assert.match(source, /PENDING_PLATFORM_PAYMENT_KEY = "alsyed_suite_pending_platform_payment"/);
  assert.match(source, /window\.sessionStorage\.setItem\(PENDING_PLATFORM_PAYMENT_KEY/);
  assert.match(source, /window\.sessionStorage\.getItem\(PENDING_PLATFORM_PAYMENT_KEY/);
  assert.match(source, /saved\.adminUserId === adminUserId/);
  assert.match(source, /Number\.isInteger\(payload\.amountPkr \* 100\)/);
  assert.match(source, /payload\.paymentReference\.length <= 160/);
  assert.match(source, /payload\.paymentReference\.trim\(\)\.length >= 3/);
  assert.match(source, /useState\(restoredPayment\?\.requestId \|\| ""\)/);
  assert.match(source, /useState\(restoredPayment\?\.payload\?\.businessId \|\| ""\)/);
  assert.match(source, /clearPendingPlatformPayment\(\)/);
});

test("manual payment approval resolves the trusted admin through the imported session helper", async () => {
  assert.match(source, /getCurrentUserId,\s*[\s\S]*?setPlatformBusinessStatus/);
  assert.match(source, /const adminUserId = getCurrentUserId\(\);/);
  assert.doesNotMatch(source, /getCurrentSession\(\)/);
});

test("payment retry recovery binds the saved request to the current user without exposing session tokens", () => {
  assert.match(source, /getCurrentUserId\(\)/);
  assert.match(clientSource, /export function getCurrentUserId\(\)\s*\{\s*return getCurrentSession\(\)\?\.user\?\.id \|\| null;/);
});
