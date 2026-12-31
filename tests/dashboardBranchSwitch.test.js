import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = () => readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("branch switch clears branch-scoped dashboard totals before selecting the next branch", async () => {
  const app = await appSource();
  const start = app.indexOf("function handleBranchChange(event)");
  const end = app.indexOf("\n  const isAdmin", start);
  assert.ok(start >= 0 && end > start, "branch change handler must exist");
  const handler = app.slice(start, end);
  for (const reset of [
    "setCloudDashboardData(null)",
    'setCloudDashboardStatus("loading")',
    'setCloudDashboardError("")',
    "setCloudProductCount(null)",
    "setCloudCustomerCount(null)"
  ]) {
    assert.ok(handler.includes(reset), `branch change must reset ${reset}`);
  }
  assert.ok(
    handler.indexOf("setCloudDashboardData(null)") < handler.indexOf("setSelectedBranchId(nextId)"),
    "previous branch dashboard data must be cleared before selecting the next branch"
  );
});

test("business switch clears branch dashboard and summary counts", async () => {
  const app = await appSource();
  const start = app.indexOf("async function handleBusinessChange(event)");
  const end = app.indexOf("\n  function handleBranchChange", start);
  assert.ok(start >= 0 && end > start, "business change handler must exist");
  const handler = app.slice(start, end);
  for (const reset of [
    "setCloudDashboardData(null)",
    'setCloudDashboardStatus("loading")',
    "setCloudProductCount(null)",
    "setCloudCustomerCount(null)"
  ]) {
    assert.ok(handler.includes(reset), `business change must reset ${reset}`);
  }
});
