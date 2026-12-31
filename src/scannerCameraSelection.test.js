import test from "node:test";
import assert from "node:assert/strict";
import { isMobileScannerDevice } from "./scannerDevice.js";

test("Android and iPhone/iPad retain camera barcode scanning", () => {
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (Linux; Android 14)"), true);
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), true);
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)"), true);
});

test("Windows and macOS laptop browsers do not expose camera scanning", () => {
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), false);
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)"), false);
});

test("desktop camera enumeration is no longer part of POS camera selection", async () => {
  const pos = await import("./posCameraConfig.js");
  assert.equal("getPosCameraSource" in pos, false);
});

test("desktop platform data cannot expose the POS camera scanner", () => {
  assert.equal(isMobileScannerDevice({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    userAgentData: { mobile: true, platform: "Windows" },
    platform: "Win32",
    maxTouchPoints: 10
  }), false);
  assert.equal(isMobileScannerDevice({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)",
    userAgentData: { mobile: true, platform: "macOS" },
    platform: "MacIntel",
    maxTouchPoints: 1
  }), false);
});
