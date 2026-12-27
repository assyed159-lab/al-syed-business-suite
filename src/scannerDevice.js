export function isMobileScannerDevice(userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "") {
  return /Android|iPhone|iPad|iPod/i.test(String(userAgent || ""));
}
