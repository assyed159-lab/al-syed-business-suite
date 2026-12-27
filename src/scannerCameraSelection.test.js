import test from "node:test";
import assert from "node:assert/strict";
import { getPosCameraSource } from "./posCameraConfig.js";
import { canUseCamera, isMobileScannerDevice } from "./scannerDevice.js";

test("mobile POS camera continues to prefer the rear camera", () => {
  assert.deepEqual(getPosCameraSource({ isMobileCamera: true, cameras: [{ id: "front" }] }), { facingMode: "environment" });
});

test("desktop POS camera selects an enumerated laptop webcam by device ID", () => {
  assert.equal(getPosCameraSource({ isMobileCamera: false, cameras: [{ id: "integrated-camera", label: "Integrated Webcam" }] }), "integrated-camera");
});

test("desktop camera falls back to user-facing mode if enumeration returns no devices", () => {
  assert.deepEqual(getPosCameraSource({ isMobileCamera: false, cameras: [] }), { facingMode: "user" });
});

test("camera availability follows browser mediaDevices support, not mobile user-agent", () => {
  assert.equal(canUseCamera({ getUserMedia() {} }), true);
  assert.equal(canUseCamera({}), false);
  assert.equal(canUseCamera(null), false);
  assert.equal(isMobileScannerDevice("Mozilla/5.0 Windows NT 10.0"), false);
});
