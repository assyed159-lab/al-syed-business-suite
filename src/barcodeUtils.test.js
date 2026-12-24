import test from "node:test";
import assert from "node:assert/strict";
import { normalizeScannedBarcode } from "./barcodeUtils.js";

test("normalizes scanner output without changing barcode characters", () => {
  assert.equal(normalizeScannedBarcode("  6900991639965  "), "6900991639965");
  assert.equal(normalizeScannedBarcode("  ABC-123  "), "ABC-123");
});

test("returns an empty string for empty scanner output", () => {
  assert.equal(normalizeScannedBarcode("   "), "");
  assert.equal(normalizeScannedBarcode(null), "");
});
