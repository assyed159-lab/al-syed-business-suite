import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Reports screen exposes daily WhatsApp report schedule controls", async () => {
  const source = await readFile(new URL("../src/Reports.jsx", import.meta.url), "utf8");
  assert.match(source, /Automatic Daily WhatsApp Report/);
  assert.match(source, /Owner WhatsApp Number/);
  assert.match(source, /Enable daily report/);
  assert.match(source, /Save Daily Report Settings/);
  assert.match(source, /saveDailyWhatsAppReportSettings/);
  assert.match(source, /scheduler activate honge/);
});

test("Supabase daily report settings are scoped to the authenticated business and admin", async () => {
  const source = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
  assert.match(source, /getDailyWhatsAppReportSettings/);
  assert.match(source, /saveDailyWhatsAppReportSettings/);
  assert.match(source, /business_id: session\.business_id/);
  assert.match(source, /business admin configure kar sakta hai/);
});
