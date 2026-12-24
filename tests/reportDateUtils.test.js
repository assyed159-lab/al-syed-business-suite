import test from "node:test";
import assert from "node:assert/strict";
import { getPakistanBusinessToday, getRecordDate, isInRange } from "../src/reportDateUtils.js";

test("report dates prefer the entered business date over createdAt", () => {
  const record = {
    date: "2026-12-05",
    createdAt: "2026-12-19T08:30:00.000Z"
  };
  const result = getRecordDate(record);
  assert.equal(result.getFullYear(), 2026);
  assert.equal(result.getMonth(), 11);
  assert.equal(result.getDate(), 5);
});

test("timestamped report records use the Pakistan business date", () => {
  const result = getRecordDate({ created_at: "2026-12-18T19:30:00.000Z" });
  assert.equal(result.getFullYear(), 2026);
  assert.equal(result.getMonth(), 11);
  assert.equal(result.getDate(), 19);
});

test("timestamp immediately before Pakistan midnight stays on the previous business day", () => {
  const result = getRecordDate({ created_at: "2026-12-18T18:59:59.000Z" });
  assert.equal(result.getFullYear(), 2026);
  assert.equal(result.getMonth(), 11);
  assert.equal(result.getDate(), 18);
});

test("report date falls back to createdAt for locale-formatted sale dates", () => {
  const record = {
    date: "19/12/2026, 11:30:00",
    createdAt: "2026-12-19T08:30:00.000Z"
  };
  const result = getRecordDate(record);
  assert.equal(result.getFullYear(), 2026);
  assert.equal(result.getMonth(), 11);
  assert.equal(result.getDate(), 19);
});

test("Pakistan Today uses the business timezone rather than the device timezone", () => {
  const result = getPakistanBusinessToday(new Date("2026-12-18T20:00:00.000Z"));
  assert.equal(result.getFullYear(), 2026);
  assert.equal(result.getMonth(), 11);
  assert.equal(result.getDate(), 19);
});

test("date range uses the selected Pakistan business date", () => {
  const start = new Date(2026, 11, 19);
  const end = new Date(2026, 11, 19);
  assert.equal(isInRange({
    created_at: "2026-12-18T19:30:00.000Z"
  }, start, end), true);
  assert.equal(isInRange({
    created_at: "2026-12-18T18:30:00.000Z"
  }, start, end), false);
});

test("invalid report dates are excluded safely", () => {
  assert.equal(getRecordDate({ date: "not-a-date" }), null);
  assert.equal(isInRange({ date: "not-a-date" }, new Date(2026, 11, 1), new Date(2026, 11, 31)), false);
});

test("date-only business dates reject impossible calendar days without rolling over", () => {
  assert.equal(getRecordDate({ date: "2026-02-31" }), null);
  assert.equal(getRecordDate({ date: "2026-13-01" }), null);
  assert.equal(getRecordDate({ date: "2026-04-31" }), null);
});

test("date-only business dates accept valid leap days only in leap years", () => {
  const leapDay = getRecordDate({ date: "2024-02-29" });
  assert.equal(leapDay.getFullYear(), 2024);
  assert.equal(leapDay.getMonth(), 1);
  assert.equal(leapDay.getDate(), 29);
  assert.equal(getRecordDate({ date: "2025-02-29" }), null);
});

test("date-only parser preserves four-digit years below 100", () => {
  const result = getRecordDate({ date: "0099-01-02" });
  assert.equal(result.getFullYear(), 99);
  assert.equal(result.getMonth(), 0);
  assert.equal(result.getDate(), 2);
});
