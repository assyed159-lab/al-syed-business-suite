import test from "node:test";
import assert from "node:assert/strict";
import {
  getDesktopCameraConstraints,
  getDesktopVideoConstraints
} from "../src/desktopCameraConfig.js";

test("desktop camera selector contains only the chosen physical webcam", () => {
  assert.deepEqual(getDesktopCameraConstraints("webcam-123"), {
    deviceId: { exact: "webcam-123" }
  });
  assert.equal(Object.keys(getDesktopCameraConstraints("webcam-123")).length, 1);
});

test("desktop camera selector falls back to the user-facing webcam", () => {
  assert.deepEqual(getDesktopCameraConstraints(), { facingMode: "user" });
  assert.equal(Object.keys(getDesktopCameraConstraints()).length, 1);
});

test("HD video constraints are supplied separately from the camera selector", () => {
  assert.deepEqual(getDesktopVideoConstraints(), {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 15, max: 30 }
  });
});
