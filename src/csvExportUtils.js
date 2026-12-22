/**
 * CSV export helpers.
 *
 * Spreadsheet applications may interpret untrusted cells beginning with
 * formula markers as executable formulas. Escape text values, while
 * preserving numeric values (including negative amounts) as numeric cells.
 */
export function csvCell(value) {
  const text = String(value ?? "");
  const isFiniteNumber = typeof value === "number" && Number.isFinite(value);
  const safeText = !isFiniteNumber && /^[\u0000-\u0020]*[=+@-]/.test(text)
    ? "'" + text
    : text;
  return '"' + safeText.replace(/"/g, '""') + '"';
}

export function buildCsv(rows) {
  return "\uFEFF" + rows
    .map(row => row.map(csvCell).join(","))
    .join("\r\n");
}
