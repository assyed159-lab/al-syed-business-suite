export function isMobileScannerDevice(environment = typeof navigator !== "undefined" ? navigator : {}) {
  const nav = environment && typeof environment === "object" ? environment : {};
  const userAgent = String(typeof environment === "string" ? environment : nav.userAgent || "");
  const browserPlatform = String(nav.platform || "");
  const userAgentDataPlatform = String(nav.userAgentData?.platform || "");
  const platform = userAgentDataPlatform || browserPlatform;
  const touchPoints = Number(nav.maxTouchPoints || 0);

  // iPadOS may report itself as macOS in User-Agent Client Hints while the
  // legacy platform remains MacIntel. Keep that known tablet path only when
  // multiple touch points are present; ordinary MacBooks stay desktop-only.
  if (/iPad/i.test(userAgent)) return true;
  if (/MacIntel|Macintosh/i.test(browserPlatform || userAgent) && touchPoints > 1) return true;

  // Explicit desktop platform data wins over a mobile/emulated UA hint. This
  // prevents laptops (including touchscreen Windows laptops) from exposing a
  // camera flow that has been unreliable there. Mobile POS/Inventory scanning
  // remains available on Android and iPhone/iPad devices.
  if (/^(Windows|macOS|Chrome OS)$/i.test(userAgentDataPlatform)) return false;
  if (/Win32|Win64|Windows|MacPPC|MacIntel|Linux x86_64|Linux i686|CrOS/i.test(platform)) return false;

  const userAgentDataMobile = nav.userAgentData?.mobile;
  if (typeof userAgentDataMobile === "boolean") return userAgentDataMobile;
  return /Android|iPhone|iPod/i.test(userAgent);
}
