export function isMobileScannerDevice(environment = typeof navigator !== "undefined" ? navigator : {}) {
  // Prefer the browser's explicit device-class signal when available. This
  // prevents desktop browsers with touch screens or unusual user-agent strings
  // from exposing the webcam scanner controls.
  const nav = environment && typeof environment === "object" ? environment : {};
  const userAgent = String(typeof environment === "string" ? environment : nav.userAgent || "");
  const userAgentDataMobile = nav.userAgentData?.mobile;
  if (typeof userAgentDataMobile === "boolean") return userAgentDataMobile;

  // iPadOS can identify itself as macOS; retain its verified mobile camera path.
  const platform = String(nav.platform || "");
  if (/iPad/i.test(userAgent)) return true;
  if (/MacIntel|Macintosh/i.test(platform || userAgent) && Number(nav.maxTouchPoints || 0) > 1) {
    return true;
  }

  return /Android|iPhone|iPod/i.test(userAgent);
}
