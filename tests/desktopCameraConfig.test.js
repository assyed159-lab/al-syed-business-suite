import test from "node:test";
import assert from "node:assert/strict";
import { getDesktopCameraConstraints } from "../src/desktopCameraConfig.js";

test("desktop camera requests HD capture while selecting the chosen physical webcam", () => {
  assert.deepEqual(getDesktopCameraConstraints("webcam-123"), {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 15, max: 30 },
    deviceId: { exact: "webcam-123" }
  });
});

test("desktop camera falls back to the user-facing webcam with HD ideals", () => {
  assert.deepEqual(getDesktopCameraConstraints(), {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 15, max: 30 },
    facingMode: "user"
  });
});
