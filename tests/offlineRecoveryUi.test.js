import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/Sales.jsx", import.meta.url), "utf8");

test("offline recovery reads only unconfirmed pending, syncing and conflict sales", () => {
  const calls = [...source.matchAll(/listOfflineSales\(([^;]*?)\)/gs)].map(match => match[1]);
  const recoveryCalls = calls.filter(call =>
    call.includes("statuses: [\"pending\", \"syncing\", \"conflict\"]")
  );
  assert.equal(recoveryCalls.length, 3, "initial recovery, post-replay and post-enqueue lists must exclude synced sales");
  assert.equal(calls.filter(call => call.includes("statuses: [\"pending\", \"syncing\", \"conflict\"]")).length, 3);
});

test("offline recovery UI explains permanent conflicts instead of showing status only", () => {
  assert.match(source, /sale\.lastError/);
  assert.match(source, /sale\.status === "conflict"/);
});

test("offline recovery copy does not promise replay while the feature flag is disabled", () => {
  assert.match(source, /OFFLINE_POS_CHECKOUT_ENABLED \? "These sales are saved/);
  assert.match(source, /Automatic replay is currently disabled pending server rollout and shop acceptance/);
});
