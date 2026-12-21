import test from "node:test";
import assert from "node:assert/strict";
import {
  makeCloudBackup,
  validateBackup,
  CLOUD_BACKUP_FORMAT,
  collectBusinessData,
  makeBackup,
  restoreBusinessData,
  makeLegacyRecoveryBackup,
  validateLegacyRecoveryArchive,
  LEGACY_RECOVERY_FORMAT,
  isBackupKey,
  isLegacyRecoveryKey
} from "./backupUtils.js";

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


function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
    key(index) { return [...values.keys()][index] ?? null; },
    get length() { return values.size; },
    snapshot() { return Object.fromEntries(values); }
  };
}

test("local backup collects business keys but excludes account and recovery secrets", () => {
  const storage = createStorage({
    "alsyed_suite_products": JSON.stringify([{ id: "p-1" }]),
    "alsyed_suite_branch_b1_sales": JSON.stringify([{ id: "s-1" }]),
    "alsyed_suite_users": JSON.stringify([{ password: "never-export" }]),
    "alsyed_suite_session": JSON.stringify({ token: "legacy-secret" }),
    "alsyed_suite_supabase_session": JSON.stringify({ access_token: "secret" }),
    "alsyed_suite_local_recovery_journal": JSON.stringify([{ key: "products" }]),
    "alsyed_suite_selected_branch": "branch-a",
    "alsyed_suite_invoice_settings": JSON.stringify({ paper: "A4" }),
    "alsyed_suite_device_business-a": "device-id",
    "unrelated_app_data": JSON.stringify({ keep: true })
  });

  assert.deepEqual(collectBusinessData(storage), {
    "alsyed_suite_products": JSON.stringify([{ id: "p-1" }]),
    "alsyed_suite_branch_b1_sales": JSON.stringify([{ id: "s-1" }])
  });
});

test("local backup validation rejects device-local preferences and licensing IDs", () => {
  assert.throws(
    () => makeBackup({
      "alsyed_suite_selected_branch": "another-device-branch"
    }),
    /invalid ya protected/
  );
  assert.throws(
    () => makeBackup({
      "alsyed_suite_device_business-a": "another-device-id"
    }),
    /invalid ya protected/
  );
});

test("local restore replaces business sections while preserving protected account keys", () => {
  const storage = createStorage({
    "alsyed_suite_products": JSON.stringify([{ id: "old-product" }]),
    "alsyed_suite_old_sales": JSON.stringify([{ id: "old-sale" }]),
    "alsyed_suite_supabase_session": JSON.stringify({ access_token: "keep-session" }),
    "alsyed_suite_local_recovery_journal": JSON.stringify([{ key: "products" }]),
    "alsyed_suite_selected_branch": "branch-a",
    "alsyed_suite_invoice_settings": JSON.stringify({ paper: "A4" }),
    "alsyed_suite_device_business-a": "device-id"
  });
  const backup = makeBackup({
    "alsyed_suite_products": JSON.stringify([{ id: "new-product" }]),
    "alsyed_suite_customers": JSON.stringify([{ id: "customer-1" }])
  }, new Date("2026-12-21T00:00:00.000Z"));

  const result = restoreBusinessData(backup, storage);

  assert.equal(result.success, true);
  assert.equal(result.restoredSections, 2);
  assert.equal(storage.getItem("alsyed_suite_products"), JSON.stringify([{ id: "new-product" }]));
  assert.equal(storage.getItem("alsyed_suite_customers"), JSON.stringify([{ id: "customer-1" }]));
  assert.equal(storage.getItem("alsyed_suite_old_sales"), null);
  assert.equal(storage.getItem("alsyed_suite_supabase_session"), JSON.stringify({ access_token: "keep-session" }));
  assert.equal(storage.getItem("alsyed_suite_local_recovery_journal"), JSON.stringify([{ key: "products" }]));
  assert.equal(storage.getItem("alsyed_suite_selected_branch"), "branch-a");
  assert.equal(storage.getItem("alsyed_suite_invoice_settings"), JSON.stringify({ paper: "A4" }));
  assert.equal(storage.getItem("alsyed_suite_device_business-a"), "device-id");
});

test("local restore rolls back prior business data when a storage write fails", () => {
  const storage = createStorage({
    "alsyed_suite_products": JSON.stringify([{ id: "original-product" }]),
    "alsyed_suite_sales": JSON.stringify([{ id: "original-sale" }])
  });
  const originalSetItem = storage.setItem.bind(storage);
  let shouldFail = true;
  storage.setItem = (key, value) => {
    if (key === "alsyed_suite_customers" && shouldFail) {
      shouldFail = false;
      throw new Error("simulated storage quota failure");
    }
    originalSetItem(key, value);
  };
  const backup = makeBackup({
    "alsyed_suite_products": JSON.stringify([{ id: "replacement-product" }]),
    "alsyed_suite_customers": JSON.stringify([{ id: "customer-1" }])
  });

  const result = restoreBusinessData(backup, storage);

  assert.equal(result.success, false);
  assert.equal(result.rollbackSucceeded, true);
  assert.match(result.error, /simulated storage quota failure/);
  assert.equal(storage.getItem("alsyed_suite_products"), JSON.stringify([{ id: "original-product" }]));
  assert.equal(storage.getItem("alsyed_suite_sales"), JSON.stringify([{ id: "original-sale" }]));
  assert.equal(storage.getItem("alsyed_suite_customers"), null);
});


test("legacy recovery export includes only unscoped non-secret records and never assigns ownership", async () => {
  const {
    collectLegacyRecoveryData,
    makeLegacyRecoveryBackup,
    LEGACY_RECOVERY_FORMAT
  } = await import("./backupUtils.js");
  const legacyProducts = JSON.stringify([{ id: "old-product" }]);
  const storage = createStorage({
    "alsyed_suite_products": legacyProducts,
    "alsyed_suite_customers": "malformed-but-preserved",
    "alsyed_suite_branch_branch-a_products": JSON.stringify([{ id: "branch-product" }]),
    "alsyed_suite_users": JSON.stringify([{ password: "secret" }]),
    "alsyed_suite_supabase_session": JSON.stringify({ access_token: "secret" }),
    "alsyed_suite_selected_branch": "branch-a",
    "alsyed_suite_invoice_settings": JSON.stringify({ paper: "A4" }),
    "alsyed_suite_device_business-a": "device-id",
    "unrelated_key": "leave-alone"
  });

  const collected = collectLegacyRecoveryData(storage);
  assert.deepEqual(collected, {
    "alsyed_suite_products": legacyProducts,
    "alsyed_suite_customers": "malformed-but-preserved"
  });

  const backup = makeLegacyRecoveryBackup(
    collected,
    new Date("2026-12-21T00:00:00.000Z")
  );
  assert.equal(backup.format, LEGACY_RECOVERY_FORMAT);
  assert.equal(backup.scope, "unassigned-legacy-local-data");
  assert.equal(backup.requiresOwnerReview, true);
  assert.equal(backup.recordCount, 2);
  assert.deepEqual(backup.data, collected);
});

test("legacy recovery archive rejects branch-scoped and protected keys", async () => {
  const { makeLegacyRecoveryBackup } = await import("./backupUtils.js");
  assert.throws(
    () => makeLegacyRecoveryBackup({
      "alsyed_suite_branch_branch-a_products": "[]"
    }),
    /invalid ya protected/
  );
  assert.throws(
    () => makeLegacyRecoveryBackup({
      "alsyed_suite_supabase_session": "{}"
    }),
    /invalid ya protected/
  );
  assert.throws(
    () => makeLegacyRecoveryBackup({
      "alsyed_suite_device_business-a": "device-id"
    }),
    /invalid ya protected/
  );
});


test("legacy archive preview validates metadata and reports safe section counts without modifying data", () => {
  const archive = makeLegacyRecoveryBackup({
    "alsyed_suite_products": JSON.stringify([{ id: "p-1" }, { id: "p-2" }]),
    "alsyed_suite_customers": JSON.stringify([{ id: "c-1" }]),
    "alsyed_suite_old_sales": "broken-json"
  }, new Date("2026-12-21T00:00:00.000Z"));

  const preview = validateLegacyRecoveryArchive(archive);

  assert.equal(preview.sectionCount, 3);
  assert.equal(preview.validSections, 2);
  assert.equal(preview.invalidSections, 1);
  assert.deepEqual(preview.preview, [
    { key: "alsyed_suite_products", validJson: true, dataType: "array", recordCount: 2 },
    { key: "alsyed_suite_customers", validJson: true, dataType: "array", recordCount: 1 },
    { key: "alsyed_suite_old_sales", validJson: false, dataType: "invalid-json", recordCount: null }
  ]);
  assert.equal(archive.format, LEGACY_RECOVERY_FORMAT);
});

test("legacy archive preview rejects wrong format, branch data and device identity", () => {
  const valid = makeLegacyRecoveryBackup({
    "alsyed_suite_products": JSON.stringify([{ id: "p-1" }])
  });
  assert.throws(
    () => validateLegacyRecoveryArchive({ ...valid, format: "alsyed-business-backup" }),
    /format valid nahi/
  );
  assert.throws(
    () => validateLegacyRecoveryArchive({
      ...valid,
      data: { "alsyed_suite_branch_branch-a_products": "[]" }
    }),
    /invalid ya protected/
  );
  assert.throws(
    () => validateLegacyRecoveryArchive({
      ...valid,
      data: { "alsyed_suite_device_business-a": "\"device-id\"" }
    }),
    /invalid ya protected/
  );
});

test("legacy archive preview rejects a false owner-review marker", () => {
  const valid = makeLegacyRecoveryBackup({});
  assert.throws(
    () => validateLegacyRecoveryArchive({ ...valid, requiresOwnerReview: false }),
    /format valid nahi/
  );
});


test("business-scoped settings cache is excluded from local and legacy backup archives", () => {
  const cacheKey = "alsyed_suite_business_settings_business-123";
  const storage = createStorage({
    "alsyed_suite_products": JSON.stringify([{ id: "p-1" }]),
    [cacheKey]: JSON.stringify({ shopName: "Cached Shop" })
  });

  assert.equal(isBackupKey(cacheKey), false);
  assert.equal(isLegacyRecoveryKey(cacheKey), false);
  assert.deepEqual(collectBusinessData(storage), {
    "alsyed_suite_products": JSON.stringify([{ id: "p-1" }])
  });
});
