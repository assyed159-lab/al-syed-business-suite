import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("stock movement export uses the shared formula-safe CSV builder", () => {
  const inventory = readFileSync(new URL("../src/Inventory.jsx", import.meta.url), "utf8");
  assert.match(inventory, /import \{ buildCsv \} from "\.\/csvExportUtils\.js"/);
  assert.match(inventory, /const csv = buildCsv\(\[columns, \.\.\.rows\]\)/);
  assert.doesNotMatch(inventory, /const csvCell = value/);
});
