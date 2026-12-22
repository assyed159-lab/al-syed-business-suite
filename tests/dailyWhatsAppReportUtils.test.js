import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDailyWhatsAppReportText,
  buildWhatsAppTemplateRequest,
  getZonedDateParts,
  isDailyReportDue
} from "../src/dailyWhatsAppReportUtils.js";

test("Pakistan timezone date and time are used for report scheduling", () => {
  const parts = getZonedDateParts(new Date("2026-12-22T18:05:00.000Z"));
  assert.equal(parts.year, "2026");
  assert.equal(parts.month, "12");
  assert.equal(parts.day, "22");
  assert.equal(parts.hour, "23");
  assert.equal(parts.minute, "05");
});

test("daily report becomes due at configured local time and remains due for retry checks", () => {
  const settings = { enabled: true, send_time: "21:00", timezone: "Asia/Karachi" };
  assert.equal(isDailyReportDue(settings, new Date("2026-12-22T15:59:00.000Z")), false);
  assert.equal(isDailyReportDue(settings, new Date("2026-12-22T16:00:00.000Z")), true);
  assert.equal(isDailyReportDue({ ...settings, enabled: false }, new Date("2026-12-22T17:00:00.000Z")), false);
});

test("daily report text includes finance, dues, stock and unavailable ledger state", () => {
  const text = buildDailyWhatsAppReportText({
    businessName: "HS Jewelers",
    reportDate: "2026-12-22",
    sales: { total: 1500, received: 1000, outstanding: 500, profit: 300, orders: 4 },
    expenses: { total: 100 },
    purchases: { total: 600 },
    supplierPayments: { total: 200 },
    returns: { total: 50, refunded: 20 },
    inventory: { outOfStock: 2, lowStock: 3 },
    cash: { available: false }
  });
  assert.match(text, /HS Jewelers/);
  assert.match(text, /Net profit: Rs\. 200/);
  assert.match(text, /Customer dues: Rs\. 500/);
  assert.match(text, /2 out, 3 low/);
  assert.match(text, /temporarily unavailable/);
  assert.ok(text.length <= 1024);
});

test("WhatsApp template request uses one approved-template body parameter", () => {
  const payload = buildWhatsAppTemplateRequest({
    to: "+923001234567",
    templateName: "daily_business_report",
    language: "en_US",
    reportText: "Daily report"
  });
  assert.equal(payload.to, "923001234567");
  assert.equal(payload.template.name, "daily_business_report");
  assert.equal(payload.template.components[0].parameters[0].text, "Daily report");
  assert.throws(() => buildWhatsAppTemplateRequest({
    to: "abc", templateName: "bad name", language: "en_US", reportText: ""
  }));
});
