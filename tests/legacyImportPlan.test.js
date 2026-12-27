import test from "node:test";
import assert from "node:assert/strict";
import { buildLegacyImportPlan, makeBackup } from "../src/backupUtils.js";

const now = new Date("2026-12-26T12:00:00.000Z");

function archive(sections) {
  const data = {};
  for (const [key, value] of Object.entries(sections)) {
    data["alsyed_suite_" + key] = JSON.stringify(value);
  }
  return makeBackup(data, now);
}

test("legacy import plan maps recognized branch-scoped master data without enabling import", () => {
  const backup = archive({
    "branch_branch-123_products": [
      { id: "p-1", name: "Lipstick", code: "LIP-1" },
      { id: "p-2", name: "Cream", code: "CRM-2" }
    ],
    "branch_branch-123_customers": [{ id: "c-1", name: "Customer" }]
  });
  const plan = buildLegacyImportPlan(backup);

  assert.equal(plan.sectionCount, 2);
  assert.equal(plan.mappedSectionCount, 2);
  assert.equal(plan.unmappedSectionCount, 0);
  assert.equal(plan.importAllowed, false);
  assert.equal(plan.sections[0].section, "products");
  assert.equal(plan.sections[0].sourceBranchId, "branch-123");
  assert.equal(plan.sections[0].candidateTarget, "Products");
  assert.equal(plan.sections[0].status, "branch-review");
  assert.equal(plan.sections[0].importAllowed, false);
  assert.ok(plan.sections[0].reviewItems.some(item => item.includes("active cloud branch")));
});

test("legacy financial sections are always blocked for reconciliation before import", () => {
  const backup = archive({
    sales: [{ id: "sale-1", total: 1500, received: 1000 }],
    purchases: [{ id: "purchase-1", total: 5000 }],
    supplier_payments: [{ id: "payment-1", amount: 1000 }]
  });
  const plan = buildLegacyImportPlan(backup);

  assert.equal(plan.financialSectionCount, 3);
  for (const section of plan.sections) {
    assert.equal(section.kind, "financial");
    assert.equal(section.status, "reconciliation-required");
    assert.equal(section.importAllowed, false);
    assert.ok(section.reviewItems.some(item => item.includes("reconcile") || item.includes("Reconcile")));
  }
});

test("duplicate and missing stable IDs block a section", () => {
  const backup = archive({
    customers: [
      { id: "duplicate", name: "A" },
      { id: "duplicate", name: "B" },
      { name: "No stable ID" }
    ]
  });
  const [section] = buildLegacyImportPlan(backup).sections;
  assert.equal(section.duplicateStableIds, 1);
  assert.equal(section.recordsWithoutStableId, 1);
  assert.equal(section.status, "blocked");
  assert.equal(section.importAllowed, false);
});

test("unknown sections and settings remain explicit manual review items", () => {
  const backup = archive({
    custom_module: [{ id: "x-1" }],
    invoice_settings: { paperSize: "A4" }
  });
  const plan = buildLegacyImportPlan(backup);
  const unknown = plan.sections.find(section => section.section === "custom_module");
  const settings = plan.sections.find(section => section.section === "invoice_settings");

  assert.equal(unknown.status, "manual-review");
  assert.equal(unknown.candidateTarget, "Manual review — no automatic target");
  assert.equal(settings.candidateTarget, "Invoice and Print Settings");
  assert.equal(settings.status, "reconciliation-required");
  assert.equal(settings.recordCount, null);
  assert.ok(settings.reviewItems.some(item => item.includes("device-local")));
});

test("legacy import planning is read-only and rejects invalid backup formats", () => {
  const backup = archive({ products: [{ id: "p-1" }] });
  const before = JSON.stringify(backup);
  const plan = buildLegacyImportPlan(backup);
  assert.equal(JSON.stringify(backup), before);
  assert.ok(plan.warnings.some(item => item.includes("does not create")));
  assert.throws(() => buildLegacyImportPlan({ ...backup, version: 999 }));
});
