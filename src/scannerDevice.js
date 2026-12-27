export function isMobileScannerDevice(userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "") {
  return /Android|iPhone|iPad|iPod/i.test(String(userAgent || ""));
}

export function canUseCamera(mediaDevices = typeof navigator !== "undefined" ? navigator.mediaDevices : null) {
  return Boolean(mediaDevices?.getUserMedia);
}
