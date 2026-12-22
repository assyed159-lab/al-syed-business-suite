/**
 * CSV export helpers.
 *
 * Spreadsheet applications may interpret cells beginning with formula
 * markers as executable formulas. Escape untrusted string values before
 * quoting them; numeric values remain numeric.
 */
export function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\\u0000-\\u0020]*[=+@-]/.test(text)
    ? `'${text}`
    : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

export function buildCsv(rows) {
  return "\\uFEFF" + rows
    .map(row => row.map(csvCell).join(","))
    .join("\\r\\n");
}
