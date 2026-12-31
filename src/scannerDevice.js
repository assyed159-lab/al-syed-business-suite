export function isMobileScannerDevice(environment = typeof navigator !== "undefined" ? navigator : {}) {
  const nav = environment && typeof environment === "object" ? environment : {};
  const userAgent = String(typeof environment === "string" ? environment : nav.userAgent || "");
  const platform = String(nav.userAgentData?.platform || nav.platform || "");
  const touchPoints = Number(nav.maxTouchPoints || 0);

  // iPadOS may report itself as a Mac. Keep that known tablet path, but do
  // not treat an ordinary touch-enabled MacBook as a mobile camera device.
  if (/iPad/i.test(userAgent)) return true;
  if (/MacIntel|Macintosh/i.test(platform || userAgent) && touchPoints > 1) return true;

  // Explicit desktop platform data wins over a mobile/emulated UA hint. This
  // prevents laptops (including touchscreen Windows laptops) from exposing a
  // camera flow that has been unreliable there. Mobile POS/Inventory scanning
  // remains available on Android and iPhone/iPad devices.
  if (/^(Windows|macOS|Chrome OS)$/i.test(String(nav.userAgentData?.platform || ""))) return false;
  if (/Win32|Win64|Windows|MacPPC|MacIntel|Linux x86_64|Linux i686|CrOS/i.test(platform)) return false;

  const userAgentDataMobile = nav.userAgentData?.mobile;
  if (typeof userAgentDataMobile === "boolean") return userAgentDataMobile;
  return /Android|iPhone|iPod/i.test(userAgent);
}
