import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/Returns.jsx", import.meta.url), "utf8");

test("Returns screen loads sales exchanges into the state it renders", () => {
  assert.match(
    source,
    /const \[cloudSales, cloudReturns, cloudProducts, cloudExchanges\] = await Promise\.all\(\[/
  );
  assert.match(source, /getCloudBranchSalesExchanges\(branchId\)/);
  assert.match(source, /setExchanges\(cloudExchanges\)/);
});


test("Returns ignores stale overlapping refresh responses", () => {
  assert.match(source, /const loadSequence = useRef\(0\)/);
  assert.match(source, /const requestId = \+\+loadSequence\.current/);
  assert.match(source, /if \(requestId !== loadSequence\.current\) return;/);
  assert.match(source, /catch \(error\) \{\s*if \(requestId !== loadSequence\.current\) return;/);
});

test("Returns invalidates in-flight cloud reads when its branch workspace unmounts", () => {
  assert.match(source, /loadSequence\.current \+= 1;[\s\S]*?removeEventListener\("salesUpdated", refresh\)/);
});
