import test from "node:test";
import assert from "node:assert/strict";
import {
  collectBusinessData,
  makeBackup,
  validateBackup,
  isBackupKey,
  isLegacyRecoveryKey,
  collectLegacyRecoveryData,
  makeLegacyRecoveryBackup,
  validateLegacyRecoveryArchive,
  MAX_FILE_SIZE
} from "../src/backupUtils.js";

function createStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(String(key), String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

test("backup collects only business data and excludes login/session secrets", () => {
  const storage = createStorage({
    alsyed_suite_products: JSON.stringify([{ id: "p1" }]),
    alsyed_suite_branch_main_sales: JSON.stringify([{ id: "s1" }]),
    alsyed_suite_users: JSON.stringify([{ pin: "1234" }]),
    alsyed_suite_session: "session-token",
    unrelated: "ignore"
  });
  assert.deepEqual(collectBusinessData(storage), {
    alsyed_suite_products: JSON.stringify([{ id: "p1" }]),
    alsyed_suite_branch_main_sales: JSON.stringify([{ id: "s1" }])
  });
});

test("backup export and validation round-trip version 1 format", () => {
  const backup = makeBackup({ alsyed_suite_products: JSON.stringify([{ id: "p1" }]) }, new Date("2026-12-18T12:00:00.000Z"));
  const entries = validateBackup(backup);
  assert.equal(entries.length, 1);
  assert.equal(backup.version, 1);
});

test("backup validation rejects protected keys and malformed record JSON", () => {
  assert.throws(() => validateBackup({
    app: "Al Syed Business Suite",
    format: "alsyed-business-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { alsyed_suite_session: "token" }
  }));
  assert.throws(() => validateBackup({
    app: "Al Syed Business Suite",
    format: "alsyed-business-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { alsyed_suite_products: "not-json" }
  }));
});

test("backup validation rejects unknown formats and invalid dates", () => {
  assert.throws(() => validateBackup({ format: "other", version: 1, data: {} }));
  assert.throws(() => validateBackup({
    app: "Al Syed Business Suite",
    format: "alsyed-business-backup",
    version: 1,
    exportedAt: "not-a-date",
    data: {}
  }));
});

test("backup key validation enforces prefix and protected-key exclusion", () => {
  assert.equal(isBackupKey("alsyed_suite_products"), true);
  assert.equal(isBackupKey("alsyed_suite_users"), false);
  assert.equal(isBackupKey("external_data"), false);
});

test("backup validator enforces size limits", () => {
  const huge = "x".repeat(MAX_FILE_SIZE);
  assert.throws(() => validateBackup({
    app: "Al Syed Business Suite",
    format: "alsyed-business-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { alsyed_suite_large: JSON.stringify(huge) }
  }));
});


test("restore replaces business data while preserving protected account keys", async () => {
  const { restoreBusinessData } = await import("../src/backupUtils.js");
  const storage = createStorage({
    alsyed_suite_products: JSON.stringify([{ id: "old" }]),
    alsyed_suite_old_module: JSON.stringify({ old: true }),
    alsyed_suite_users: JSON.stringify([{ username: "owner" }]),
    alsyed_suite_session: "owner-session"
  });
  const backup = makeBackup({
    alsyed_suite_products: JSON.stringify([{ id: "new" }])
  });
  const result = restoreBusinessData(backup, storage);
  assert.equal(result.success, true);
  assert.deepEqual(JSON.parse(storage.getItem("alsyed_suite_products")), [{ id: "new" }]);
  assert.equal(storage.getItem("alsyed_suite_old_module"), null);
  assert.equal(storage.getItem("alsyed_suite_users"), JSON.stringify([{ username: "owner" }]));
  assert.equal(storage.getItem("alsyed_suite_session"), "owner-session");
});

test("restore rolls back previous business data if a write fails", async () => {
  const { restoreBusinessData } = await import("../src/backupUtils.js");
  const values = new Map([
    ["alsyed_suite_products", JSON.stringify([{ id: "old" }])],
    ["alsyed_suite_customers", JSON.stringify([{ id: "customer-old" }])]
  ]);
  let fail = true;
  const storage = {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) {
      if (fail && key === "alsyed_suite_customers" && value.includes("new-customer")) {
        fail = false;
        throw new Error("Simulated write failure");
      }
      values.set(String(key), String(value));
    },
    removeItem(key) { values.delete(key); }
  };
  const backup = makeBackup({
    alsyed_suite_products: JSON.stringify([{ id: "new" }]),
    alsyed_suite_customers: JSON.stringify([{ id: "new-customer" }])
  });
  const result = restoreBusinessData(backup, storage);
  assert.equal(result.success, false);
  assert.equal(result.rollbackSucceeded, true);
  assert.deepEqual(JSON.parse(storage.getItem("alsyed_suite_products")), [{ id: "old" }]);
  assert.deepEqual(JSON.parse(storage.getItem("alsyed_suite_customers")), [{ id: "customer-old" }]);
});


test("invalid backup is rejected without touching existing business data", async () => {
  const { restoreBusinessData } = await import("../src/backupUtils.js");
  const storage = createStorage({
    alsyed_suite_products: JSON.stringify([{ id: "keep-me" }]),
    alsyed_suite_customers: JSON.stringify([{ id: "also-keep" }])
  });
  const before = {
    products: storage.getItem("alsyed_suite_products"),
    customers: storage.getItem("alsyed_suite_customers")
  };
  assert.throws(() => restoreBusinessData({
    app: "Al Syed Business Suite",
    format: "alsyed-business-backup",
    version: 99,
    exportedAt: new Date().toISOString(),
    data: {}
  }, storage));
  assert.equal(storage.getItem("alsyed_suite_products"), before.products);
  assert.equal(storage.getItem("alsyed_suite_customers"), before.customers);
});


test("backup export refuses data that exceeds the maximum file size", () => {
  const oversizedValue = JSON.stringify("x".repeat(MAX_FILE_SIZE));
  assert.throws(() => makeBackup({
    alsyed_suite_large: oversizedValue
  }), /20 MB/);
});


test("restore reports when rollback itself cannot complete", async () => {
  const { restoreBusinessData } = await import("../src/backupUtils.js");
  const values = new Map([
    ["alsyed_suite_products", JSON.stringify([{ id: "old" }])]
  ]);
  const storage = {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) {
      if (key === "alsyed_suite_products" && value.includes("new")) {
        throw new Error("Incoming write failed");
      }
      values.set(String(key), String(value));
    },
    removeItem() {
      throw new Error("Rollback cleanup failed");
    }
  };
  const backup = makeBackup({
    alsyed_suite_products: JSON.stringify([{ id: "new" }])
  });
  const result = restoreBusinessData(backup, storage);
  assert.equal(result.success, false);
  assert.equal(result.rollbackSucceeded, false);
  assert.equal(result.error, "Incoming write failed");
  assert.equal(result.rollbackError, "Rollback cleanup failed");
});


test("business backups exclude device-local preferences and transient settings caches", () => {
  const storage = createStorage({
    alsyed_suite_products: JSON.stringify([{ id: "p1" }]),
    alsyed_suite_selected_branch: "branch-a",
    alsyed_suite_invoice_settings: JSON.stringify({ paper: "A4" }),
    alsyed_suite_device_business_a: "device-id",
    alsyed_suite_business_settings_business_a: JSON.stringify({ name: "cached" })
  });
  assert.deepEqual(collectBusinessData(storage), {
    alsyed_suite_products: JSON.stringify([{ id: "p1" }])
  });
  for (const key of [
    "alsyed_suite_selected_branch",
    "alsyed_suite_invoice_settings",
    "alsyed_suite_device_business_a",
    "alsyed_suite_business_settings_business_a"
  ]) assert.equal(isBackupKey(key), false);
});

test("legacy recovery archive collects only unscoped non-secret browser records", () => {
  const storage = createStorage({
    alsyed_suite_products: JSON.stringify([{ id: "p1" }]),
    alsyed_suite_customers: "malformed-but-preserved",
    alsyed_suite_sales: JSON.stringify([{ id: "s1" }]),
    alsyed_suite_branch_branch_a_products: JSON.stringify([{ id: "branch-p1" }]),
    alsyed_suite_users: JSON.stringify([{ password: "secret" }]),
    alsyed_suite_session: "session-secret",
    alsyed_suite_supabase_session: JSON.stringify({ access_token: "secret" }),
    alsyed_suite_selected_branch: "branch-a",
    alsyed_suite_invoice_settings: JSON.stringify({ paper: "A4" }),
    alsyed_suite_device_business_a: "device-id",
    alsyed_suite_business_settings_business_a: JSON.stringify({ name: "cached" }),
    unrelated: "leave-alone"
  });
  assert.deepEqual(collectLegacyRecoveryData(storage), {
    alsyed_suite_products: JSON.stringify([{ id: "p1" }]),
    alsyed_suite_customers: "malformed-but-preserved",
    alsyed_suite_sales: JSON.stringify([{ id: "s1" }])
  });
  assert.equal(isLegacyRecoveryKey("alsyed_suite_branch_branch_a_products"), false);
  assert.equal(isLegacyRecoveryKey("alsyed_suite_products"), true);
});

test("legacy recovery archive remains unassigned and previews malformed JSON without modifying source", () => {
  const raw = "not-json";
  const archive = makeLegacyRecoveryBackup({
    alsyed_suite_products: JSON.stringify([{ id: "p1" }]),
    alsyed_suite_customers: raw
  }, new Date("2026-12-21T00:00:00.000Z"));
  const preview = validateLegacyRecoveryArchive(archive);
  assert.equal(archive.scope, "unassigned-legacy-local-data");
  assert.equal(archive.requiresOwnerReview, true);
  assert.equal(archive.recordCount, 2);
  assert.equal(preview.sectionCount, 2);
  assert.equal(preview.validSections, 1);
  assert.equal(preview.invalidSections, 1);
  assert.equal(archive.data.alsyed_suite_customers, raw);
});

test("legacy recovery archive rejects protected keys, branch keys and incorrect metadata", () => {
  assert.throws(() => makeLegacyRecoveryBackup({
    alsyed_suite_session: "secret"
  }), /invalid ya protected/);
  assert.throws(() => makeLegacyRecoveryBackup({
    alsyed_suite_branch_branch_a_sales: "[]"
  }), /invalid ya protected/);
  const valid = makeLegacyRecoveryBackup({});
  assert.throws(() => validateLegacyRecoveryArchive({
    ...valid,
    requiresOwnerReview: false
  }), /format valid nahi/);
});

test("local restore preserves device-local preferences and transient cloud cache", async () => {
  const { restoreBusinessData } = await import("../src/backupUtils.js");
  const storage = createStorage({
    alsyed_suite_products: JSON.stringify([{ id: "old" }]),
    alsyed_suite_selected_branch: "branch-a",
    alsyed_suite_invoice_settings: JSON.stringify({ paper: "A4" }),
    alsyed_suite_device_business_a: "device-id",
    alsyed_suite_business_settings_business_a: JSON.stringify({ name: "cached" })
  });
  const backup = makeBackup({
    alsyed_suite_products: JSON.stringify([{ id: "new" }])
  });
  const result = restoreBusinessData(backup, storage);
  assert.equal(result.success, true);
  assert.deepEqual(JSON.parse(storage.getItem("alsyed_suite_products")), [{ id: "new" }]);
  assert.equal(storage.getItem("alsyed_suite_selected_branch"), "branch-a");
  assert.equal(storage.getItem("alsyed_suite_invoice_settings"), JSON.stringify({ paper: "A4" }));
  assert.equal(storage.getItem("alsyed_suite_device_business_a"), "device-id");
  assert.equal(storage.getItem("alsyed_suite_business_settings_business_a"), JSON.stringify({ name: "cached" }));
});
