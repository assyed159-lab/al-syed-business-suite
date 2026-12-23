import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeCloudBackup,
  makeCloudBackup,
  CLOUD_BACKUP_FORMAT,
  CLOUD_BACKUP_VERSION
} from "../src/backupUtils.js";

const business = { id: "business-1", name: "HS Jewelers and cosmetics" };
const now = new Date("2026-12-23T10:00:00.000Z");

function sample(data = {
  products: [
    { id: "product-1", business_id: "business-1" },
    { id: "product-2", business_id: "business-1" }
  ],
  branch_memberships: [
    { branch_id: "branch-1", user_id: "staff-1", business_id: "business-1" }
  ]
}) {
  return makeCloudBackup(data, business, now);
}

test("cloud backup inspector reports valid table and record counts", () => {
  const report = analyzeCloudBackup(sample());
  assert.equal(report.businessId, business.id);
  assert.equal(report.businessName, business.name);
  assert.equal(report.tableCount, 2);
  assert.equal(report.totalRecords, 3);
  assert.equal(report.duplicateStableIds, 0);
  assert.equal(report.recordsWithoutStableId, 0);
  assert.equal(report.businessIdMismatches, 0);
  assert.equal(report.tables[0].name, "products");
});

test("cloud backup inspector detects duplicate IDs, missing IDs, and business mismatches", () => {
  const archive = sample({
    products: [
      { id: "same", business_id: "business-1" },
      { id: "same", business_id: "other-business" },
      { sku: "without-id", business_id: "business-1" }
    ]
  });
  const report = analyzeCloudBackup(archive);
  assert.equal(report.duplicateStableIds, 1);
  assert.equal(report.recordsWithoutStableId, 1);
  assert.equal(report.businessIdMismatches, 1);
  assert.ok(report.warnings.some(item => item.includes("Duplicate IDs")));
  assert.ok(report.warnings.some(item => item.includes("business_id")));
});

test("cloud backup inspector rejects invalid archive metadata and business identity", () => {
  const archive = sample();
  assert.throws(() => analyzeCloudBackup({ ...archive, format: "other" }));
  assert.throws(() => analyzeCloudBackup({ ...archive, version: CLOUD_BACKUP_VERSION + 1 }));
  assert.throws(() => analyzeCloudBackup({ ...archive, exportedAt: "not-a-date" }));
  assert.throws(() => analyzeCloudBackup({ ...archive, business: { id: "" } }));
  assert.equal(archive.format, CLOUD_BACKUP_FORMAT);
});

test("cloud backup inspector rejects tampered record-count manifests", () => {
  const archive = sample();
  assert.throws(() => analyzeCloudBackup({
    ...archive,
    recordCounts: { ...archive.recordCounts, products: 999 }
  }), /record-count manifest/);
  assert.throws(() => analyzeCloudBackup({
    ...archive,
    totalRecords: archive.totalRecords + 1
  }), /total record count/);
});

test("cloud backup inspector rejects invalid rows and foreign table keys", () => {
  const archive = sample();
  assert.throws(() => analyzeCloudBackup({
    ...archive,
    data: { "bad-table-name": [] },
    recordCounts: { "bad-table-name": 0 },
    totalRecords: 0
  }));
  assert.throws(() => analyzeCloudBackup({
    ...archive,
    data: { products: [null] },
    recordCounts: { products: 1 },
    totalRecords: 1
  }));
});

test("cloud backup inspection remains read-only and clearly disclaims restore", () => {
  const archive = sample();
  const before = JSON.stringify(archive);
  const report = analyzeCloudBackup(archive);
  assert.equal(JSON.stringify(archive), before);
  assert.ok(report.warnings.some(item => item.includes("Read-only")));
  assert.ok(report.warnings.some(item => item.includes("not a one-click restore")));
});


test("cloud backup inspector respects the composite branch membership identity", () => {
  const archive = sample({
    branch_memberships: [
      { branch_id: "branch-1", user_id: "staff-1" },
      { branch_id: "branch-2", user_id: "staff-1" },
      { branch_id: "branch-1", user_id: "staff-1" }
    ]
  });
  const report = analyzeCloudBackup(archive);
  assert.equal(report.duplicateStableIds, 1);
  assert.equal(report.recordsWithoutStableId, 0);
});
