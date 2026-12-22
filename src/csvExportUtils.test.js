import test from "node:test";
import assert from "node:assert/strict";
import { csvCell, buildCsv } from "./csvExportUtils.js";

test("CSV cells quote values and escape embedded quotes", () => {
  assert.equal(csvCell('HS "Jewelers"'), '"HS ""Jewelers"""');
});

test("CSV cells neutralize spreadsheet formula prefixes in text values", () => {
  for (const value of ["=1+1", "+SUM(A1:A2)", "-1+2", "@SUM(A1)", "  =HYPERLINK(\"https://example.com\")", "\t@cmd"]) {
    assert.ok(csvCell(value).startsWith('"\''), `Expected formula-like value to be escaped: ${value}`);
  }
});

test("CSV keeps numeric amounts numeric and does not alter ordinary text", () => {
  assert.equal(csvCell(-125.5), '"-125.5"');
  assert.equal(csvCell("MODS LOTION"), '"MODS LOTION"');
  assert.equal(csvCell("03257967143"), '"03257967143"');
});

test("CSV builder keeps UTF-8 BOM and CRLF rows while escaping every cell", () => {
  assert.equal(
    buildCsv([["Product", "Amount"], ["=2+2", 250], ["Normal", -5]]),
    '\\uFEFF"Product","Amount"\\r\\n"\'=2+2","250"\\r\\n"Normal","-5"'
  );
});
