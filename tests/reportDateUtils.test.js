import test from "node:test";
import assert from "node:assert/strict";
import { getRecordDate, isInRange } from "../src/reportDateUtils.js";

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

test("report date falls back to createdAt for locale-formatted sale dates", () => {
  const record = {
    date: "19/12/2026, 11:30:00",
    createdAt: "2026-12-19T08:30:00.000Z"
  };
  assert.equal(getRecordDate(record).toISOString(), "2026-12-19T08:30:00.000Z");
});

test("report date supports Supabase created_at timestamps", () => {
  assert.equal(
    getRecordDate({ created_at: "2026-12-18T10:00:00.000Z" }).toISOString(),
    "2026-12-18T10:00:00.000Z"
  );
});

test("date range uses the selected business date", () => {
  const start = new Date(2026, 11, 1);
  const end = new Date(2026, 11, 10);
  assert.equal(isInRange({
    date: "2026-12-05",
    createdAt: "2026-12-19T08:30:00.000Z"
  }, start, end), true);
  assert.equal(isInRange({
    date: "2026-12-15",
    createdAt: "2026-12-05T08:30:00.000Z"
  }, start, end), false);
});
