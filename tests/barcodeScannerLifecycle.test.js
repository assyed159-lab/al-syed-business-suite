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
