import test from "node:test";
import assert from "node:assert/strict";
import {
  makeCloudBackup,
  makeBackup,
  restoreBusinessData,
  validateBackup,
  CLOUD_BACKUP_FORMAT
} from "./backupUtils.js";

function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(String(key), String(value)); },
    removeItem(key) { values.delete(String(key)); },
    snapshot() { return Object.fromEntries(values); }
  };
}

test("cloud backup uses a separate archive format and records table counts", () => {
  const backup = makeCloudBackup(
    {
      businesses: [{ id: "business-1", name: "Test Shop" }],
      products: [{ id: "product-1" }, { id: "product-2" }],
      sales: []
    },
    { id: "business-1", name: "Test Shop" },
    new Date("2026-12-21T00:00:00.000Z")
  );

  assert.equal(backup.format, CLOUD_BACKUP_FORMAT);
  assert.equal(backup.scope, "single-business");
  assert.equal(backup.totalRecords, 3);
  assert.deepEqual(backup.recordCounts, {
    businesses: 1,
    products: 2,
    sales: 0
  });
  assert.ok(backup.warnings.some(value => value.includes("Auth accounts")));
});

test("local browser restore rejects a Supabase cloud export", () => {
  const backup = makeCloudBackup(
    { products: [{ id: "product-1" }] },
    { id: "business-1", name: "Test Shop" }
  );

  assert.throws(() => validateBackup(backup), /Backup format valid nahi hai/);
});

test("cloud backup rejects invalid table payloads and missing business identity", () => {
  assert.throws(
    () => makeCloudBackup({ products: "not-an-array" }, { id: "business-1" }),
    /invalid table data/
  );
  assert.throws(
    () => makeCloudBackup({ products: [{ id: "product-1" }] }, null),
    /business identity/
  );
  assert.throws(
    () => makeCloudBackup({ products: [null] }, { id: "business-1" }),
    /invalid record/
  );
});


test("legacy backup dry-run reports shapes, counts and possible ID conflicts without changing input", async () => {
  const { makeBackup, analyzeLegacyBackup } = await import("./backupUtils.js");
  const backup = makeBackup({
    "alsyed_suite_sales": JSON.stringify([
      { id: "sale-1", total: 100 },
      { id: "sale-1", total: 200 },
      { total: 50 }
    ]),
    "alsyed_suite_branch_branch-1_customers": JSON.stringify([
      { _id: "customer-1", name: "A" }
    ]),
    "alsyed_suite_settings": JSON.stringify({ currency: "PKR" })
  });
  const before = JSON.stringify(backup);
  const report = analyzeLegacyBackup(backup);

  assert.equal(report.sectionCount, 3);
  assert.equal(report.arraySectionCount, 2);
  assert.equal(report.totalArrayRecords, 4);
  assert.equal(report.duplicateStableIds, 1);
  assert.equal(report.recordsWithoutStableId, 1);
  assert.equal(report.branchScopedSections, 1);
  assert.equal(report.legacyUnscopedSections, 2);
  assert.equal(JSON.stringify(backup), before);
  assert.ok(report.warnings.some(value => value.includes("Read-only")));
});

test("legacy backup dry-run rejects cloud exports and malformed backups", async () => {
  const { analyzeLegacyBackup } = await import("./backupUtils.js");
  assert.throws(() => analyzeLegacyBackup({
    app: "Al Syed Business Suite",
    format: CLOUD_BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { products: [] }
  }), /Backup format valid nahi hai/);
});


test("local restore replaces business sections but preserves session and unrelated keys", () => {
  const storage = createMemoryStorage({
    alsyed_suite_sales: JSON.stringify([{ id: "old-sale" }]),
    alsyed_suite_products: JSON.stringify([{ id: "old-product" }]),
    alsyed_suite_session: JSON.stringify({ user: "keep" }),
    alsyed_suite_supabase_session: JSON.stringify({ token: "keep" }),
    unrelated_preference: "keep"
  });
  const backup = makeBackup({
    alsyed_suite_sales: JSON.stringify([{ id: "restored-sale" }]),
    alsyed_suite_settings: JSON.stringify({ currency: "PKR" })
  });

  const result = restoreBusinessData(backup, storage);
  const after = storage.snapshot();

  assert.equal(result.success, true);
  assert.equal(result.restoredSections, 2);
  assert.deepEqual(JSON.parse(after.alsyed_suite_sales), [{ id: "restored-sale" }]);
  assert.equal(after.alsyed_suite_products, undefined);
  assert.deepEqual(JSON.parse(after.alsyed_suite_settings), { currency: "PKR" });
  assert.deepEqual(JSON.parse(after.alsyed_suite_session), { user: "keep" });
  assert.deepEqual(JSON.parse(after.alsyed_suite_supabase_session), { token: "keep" });
  assert.equal(after.unrelated_preference, "keep");
});

test("local restore rolls back all prior business sections after an incoming write fails", () => {
  const storage = createMemoryStorage({
    alsyed_suite_sales: JSON.stringify([{ id: "original-sale" }]),
    alsyed_suite_products: JSON.stringify([{ id: "original-product" }]),
    alsyed_suite_session: JSON.stringify({ user: "keep" })
  });
  const before = storage.snapshot();
  const backup = makeBackup({
    alsyed_suite_sales: JSON.stringify([{ id: "new-sale" }]),
    alsyed_suite_products: JSON.stringify([{ id: "new-product" }]),
    alsyed_suite_settings: JSON.stringify({ currency: "PKR" })
  });
  const originalSetItem = storage.setItem;
  let failOnce = true;
  storage.setItem = (key, value) => {
    if (key === "alsyed_suite_products" && failOnce) {
      failOnce = false;
      throw new Error("Simulated storage quota failure");
    }
    originalSetItem(key, value);
  };

  const result = restoreBusinessData(backup, storage);

  assert.equal(result.success, false);
  assert.equal(result.rollbackSucceeded, true);
  assert.match(result.error, /Simulated storage quota failure/);
  assert.deepEqual(storage.snapshot(), before);
});

test("invalid local restore input is rejected without mutating existing business data", () => {
  const storage = createMemoryStorage({
    alsyed_suite_sales: JSON.stringify([{ id: "safe-sale" }])
  });
  const before = storage.snapshot();

  assert.throws(() => restoreBusinessData({ format: "wrong" }, storage));
  assert.deepEqual(storage.snapshot(), before);
});
