import test from "node:test";
import assert from "node:assert/strict";
import { normalizePosPaymentMethod, parsePosQuantity } from "../src/posQuantityUtils.js";

test("POS quantity accepts whole and fractional quantities up to three decimal places", () => {
  assert.equal(parsePosQuantity("1"), 1);
  assert.equal(parsePosQuantity("1.25"), 1.25);
  assert.equal(parsePosQuantity("1.250"), 1.25);
  assert.equal(parsePosQuantity("0.001"), 0.001);
  assert.equal(parsePosQuantity("999999"), 999999);
});

test("POS quantity rejects zero, negatives, excessive precision and invalid values", () => {
  for (const value of ["", "0", "-1", "1.0001", "1000000", "abc", "Infinity", null, undefined]) {
    assert.equal(parsePosQuantity(value), null, String(value));
  }
});

test("POS payment methods map UI labels to the server RPC contract", () => {
  assert.equal(normalizePosPaymentMethod("Cash"), "cash");
  assert.equal(normalizePosPaymentMethod("JazzCash"), "jazzcash");
  assert.equal(normalizePosPaymentMethod("Easypaisa"), "easypaisa");
  assert.equal(normalizePosPaymentMethod("Bank Transfer"), "bank");
  assert.equal(normalizePosPaymentMethod("bank"), "bank");
  assert.equal(normalizePosPaymentMethod("Card"), "card");
  assert.equal(normalizePosPaymentMethod("Unknown"), "other");
});
