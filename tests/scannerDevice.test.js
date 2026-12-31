import test from "node:test";
import assert from "node:assert/strict";
import { isMobileScannerDevice } from "../src/scannerDevice.js";

test("camera barcode scanning is enabled for Android and iPhone devices", () => {
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (Linux; Android 14)"), true);
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), true);
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"), true);
});

test("camera barcode scanning is disabled for laptop and desktop browsers", () => {
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), false);
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)"), false);
  assert.equal(isMobileScannerDevice(""), false);
});

test("desktop platform data overrides mobile emulation and touchscreen hints", () => {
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

test("iPadOS touch devices and Android mobile platform keep camera scanning", () => {
  assert.equal(isMobileScannerDevice({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)",
    platform: "MacIntel",
    maxTouchPoints: 5
  }), true);
  assert.equal(isMobileScannerDevice({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)",
    userAgentData: { mobile: true, platform: "macOS" },
    platform: "MacIntel",
    maxTouchPoints: 5
  }), true);
  assert.equal(isMobileScannerDevice({
    userAgent: "Mozilla/5.0 (Linux; Android 14)",
    userAgentData: { mobile: true, platform: "Android" },
    platform: "Linux armv8l"
  }), true);
});
