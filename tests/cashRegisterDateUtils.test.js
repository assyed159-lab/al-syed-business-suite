import test from "node:test";
import assert from "node:assert/strict";
import { isValidCashRegisterClosingDate } from "../src/cashRegisterDateUtils.js";

test("accepts valid ISO closing dates", () => {
  assert.equal(isValidCashRegisterClosingDate("2026-12-25"), true);
  assert.equal(isValidCashRegisterClosingDate("2024-02-29"), true);
});

test("rejects malformed and impossible calendar dates", () => {
  for (const value of [
    "", null, undefined, 20261225, "25-12-2026", "2026/12/25",
    "2026-2-05", "2026-13-01", "2026-04-31", "2025-02-29",
    "0000-01-01", "2026-12-25T00:00:00Z"
  ]) {
    assert.equal(isValidCashRegisterClosingDate(value), false, String(value));
  }
});
