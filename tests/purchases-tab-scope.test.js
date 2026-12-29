import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/Purchases.jsx", import.meta.url), "utf8");

test("purchase and payment history logic stays inside the Purchases component", () => {
  const componentEnd = source.indexOf("\nfunction Field(");
  const fieldStart = componentEnd;
  assert.ok(componentEnd > 0, "Field input component should be declared after Purchases");
  const purchasesBody = source.slice(0, componentEnd);
  const fieldBody = source.slice(fieldStart);

  assert.ok(purchasesBody.includes("const visiblePurchases = useMemo("));
  assert.ok(purchasesBody.includes("const visiblePayments = useMemo("));
  assert.ok(purchasesBody.includes("function exportVisiblePurchases()"));
  assert.ok(purchasesBody.includes("function exportVisiblePayments()"));

  for (const name of ["purchases", "payments", "purchaseHistorySearch", "paymentHistorySearch", "branchId", "cloudStatus"]) {
    assert.equal(fieldBody.includes(name), false, `Field must not reference Purchases state: ${name}`);
  }
});

test("purchase history hooks are declared before the Purchases JSX render", () => {
  const renderStart = source.indexOf('return (\n    <div className="purchase-page">');
  assert.ok(renderStart > 0);
  assert.ok(source.indexOf("const visiblePurchases = useMemo(") < renderStart);
  assert.ok(source.indexOf("const visiblePayments = useMemo(") < renderStart);
});
