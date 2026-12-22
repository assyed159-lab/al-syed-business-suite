import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reports = await readFile(new URL("../src/Reports.jsx", import.meta.url), "utf8");

test("business reports expose WhatsApp sharing with cloud-backed report context", () => {
  assert.match(reports, /buildWhatsAppBusinessReportMessage/);
  assert.match(reports, /normalizeWhatsAppNumber\(enteredPhone\)/);
  assert.match(reports, /businessName,/);
  assert.match(reports, /cashLedgerStatus: cloudLedgerStatus/);
  assert.match(reports, /Share WhatsApp Report/);
  assert.match(reports, /getCloudBusinessSettings\(\)/);
  assert.match(reports, /getCloudBranchProducts\(branchId\)/);
  assert.match(reports, /getStockAlertSnapshot\(products\)/);
});
