import test from "node:test";
import assert from "node:assert/strict";
import {
  makeCloudBackup,
  validateBackup,
  CLOUD_BACKUP_FORMAT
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
