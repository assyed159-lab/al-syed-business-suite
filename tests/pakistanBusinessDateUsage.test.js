import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const expenses = await readFile(new URL("../src/Expenses.jsx", import.meta.url), "utf8");
const purchases = await readFile(new URL("../src/Purchases.jsx", import.meta.url), "utf8");

test("expense, purchase and supplier payment defaults use Pakistan business date", () => {
  assert.match(expenses, /getPakistanBusinessDateKey/);
  assert.doesNotMatch(expenses, /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/);
  assert.match(purchases, /getPakistanBusinessDateKey/);
  assert.doesNotMatch(purchases, /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/);
});
