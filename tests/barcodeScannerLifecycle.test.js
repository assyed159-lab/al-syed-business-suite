import test from "node:test";
import assert from "node:assert/strict";
import { createScannerTeardown } from "../src/barcodeScannerLifecycle.js";

test("scanner teardown stops the camera before clearing its video element", async () => {
  const events = [];
  const scanner = {
    isScanning: true,
    async stop() { events.push("stop"); },
    clear() { events.push("clear"); }
  };
  const stopAndClear = createScannerTeardown(() => scanner);

  await stopAndClear();

  assert.deepEqual(events, ["stop", "clear"]);
});

test("scanner teardown clears an already-stopped scanner without stopping again", async () => {
  const events = [];
  const scanner = {
    isScanning: false,
    async stop() { events.push("stop"); },
    clear() { events.push("clear"); }
  };

  await createScannerTeardown(() => scanner)();

  assert.deepEqual(events, ["clear"]);
});

test("scanner teardown still clears the video element when camera stop rejects", async () => {
  const events = [];
  const scanner = {
    isScanning: true,
    async stop() { events.push("stop"); throw new Error("camera already stopped"); },
    clear() { events.push("clear"); }
  };

  await assert.doesNotReject(createScannerTeardown(() => scanner)());
  assert.deepEqual(events, ["stop", "clear"]);
});

test("concurrent scanner teardown calls share one stop-and-clear operation", async () => {
  const events = [];
  let releaseStop;
  const scanner = {
    isScanning: true,
    stop() {
      events.push("stop-start");
      return new Promise(resolve => { releaseStop = () => { events.push("stop-end"); resolve(); }; });
    },
    clear() { events.push("clear"); }
  };
  const stopAndClear = createScannerTeardown(() => scanner);

  const first = stopAndClear();
  const second = stopAndClear();
  releaseStop();
  await Promise.all([first, second]);

  assert.deepEqual(events, ["stop-start", "stop-end", "clear"]);
});

import { isMobileScannerDevice } from "../src/scannerDevice.js";

test("desktop browsers never expose camera scanning, including touch-enabled laptops", () => {
  for (const environment of [
    { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0", platform: "Win32", maxTouchPoints: 0 },
    { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0", platform: "Win32", maxTouchPoints: 10, userAgentData: { mobile: false } },
    { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)", platform: "MacIntel", maxTouchPoints: 0 },
    { userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0", platform: "Linux x86_64", maxTouchPoints: 0 }
  ]) assert.equal(isMobileScannerDevice(environment), false);
});

test("mobile phones and iPads retain the verified camera scanner path", () => {
  for (const environment of [
    { userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9)" },
    { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
    { userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)" },
    { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", platform: "MacIntel", maxTouchPoints: 5 }
  ]) assert.equal(isMobileScannerDevice(environment), true);
});

test("browser mobile-class signal overrides conflicting user-agent text", () => {
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (Linux; Android 15; Pixel 9)"), true);
  assert.equal(isMobileScannerDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), false);
  assert.equal(isMobileScannerDevice({
    userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9)",
    userAgentData: { mobile: false }
  }), false);
  assert.equal(isMobileScannerDevice({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    userAgentData: { mobile: true }
  }), true);
});
