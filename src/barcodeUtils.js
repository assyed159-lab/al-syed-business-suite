export function normalizeScannedBarcode(value) {
  return String(value ?? "").trim();
}
