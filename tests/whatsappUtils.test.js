import test from "node:test";
import assert from "node:assert/strict";
import { normalizeWhatsAppNumber } from "../src/whatsappUtils.js";

test("normalizes common Pakistan mobile formats", () => {
  assert.equal(normalizeWhatsAppNumber("0300 1234567"), "923001234567");
  assert.equal(normalizeWhatsAppNumber("+92 300-1234567"), "923001234567");
  assert.equal(normalizeWhatsAppNumber("3001234567"), "923001234567");
  assert.equal(normalizeWhatsAppNumber("0092 300 1234567"), "923001234567");
});

test("preserves valid international numbers", () => {
  assert.equal(normalizeWhatsAppNumber("+1 (415) 555-2671"), "14155552671");
});

test("rejects empty, short, and overlong numbers", () => {
  assert.equal(normalizeWhatsAppNumber(""), "");
  assert.equal(normalizeWhatsAppNumber("12345"), "");
  assert.equal(normalizeWhatsAppNumber("1234567890123456"), "");
});
