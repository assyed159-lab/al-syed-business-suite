import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const files = ["Sales.jsx", "SalesClassic.jsx"].map(name => ({
  name,
  source: readFileSync(new URL("../src/" + name, import.meta.url), "utf8")
}));

for (const { name, source } of files) {
  test(name + " ignores stale POS product refresh responses", () => {
    assert.match(source, /const productLoadSequence = useRef\(0\)/);
    assert.match(source, /const productRequestId = \+\+productLoadSequence\.current/);
    assert.match(source, /const requestId = \+\+productLoadSequence\.current/);
    assert.match(source, /if \(requestId !== productLoadSequence\.current\) return false;/);
    assert.match(source, /productLoadSequence\.current \+= 1;/);
  });

  test(name + " ignores stale POS customer refresh responses", () => {
    assert.match(source, /const customerLoadSequence = useRef\(0\)/);
    assert.match(source, /const customerRequestId = \+\+customerLoadSequence\.current/);
    assert.match(source, /const requestId = \+\+customerLoadSequence\.current/);
    assert.match(source, /if \(requestId !== customerLoadSequence\.current\) return false;/);
    assert.match(source, /customerLoadSequence\.current \+= 1;/);
  });

  test(name + " applies only the latest business tax settings refresh", () => {
    assert.match(source, /const taxSettingsLoadSequence = useRef\(0\)/);
    assert.match(source, /const requestId = \+\+taxSettingsLoadSequence\.current/);
    assert.match(source, /requestId !== taxSettingsLoadSequence\.current/);
    assert.match(source, /taxSettingsLoadSequence\.current \+= 1;/);
  });
}

test("POS initial catalogue load keeps completing when a manual refresh supersedes its snapshot", () => {
  for (const { source } of files) {
    assert.match(source, /if \(productRequestId === productLoadSequence\.current && customerRequestId === customerLoadSequence\.current\) \{/);
    assert.match(source, /if \(productRequestId === productLoadSequence\.current\) setProducts\(cloudProducts\)/);
    assert.match(source, /if \(customerRequestId === customerLoadSequence\.current\) setCustomers\(cloudCustomers\)/);
  }
});
