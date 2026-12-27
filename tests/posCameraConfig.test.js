import test from "node:test";
import assert from "node:assert/strict";
import { getPosCameraDecoderConfig } from "../src/posCameraConfig.js";

const formats = ["qr", "ean13", "ean8", "code128", "code39", "aztec"];

test("mobile POS keeps native decoder enabled and preserves every format", () => {
  assert.deepEqual(getPosCameraDecoderConfig({ isMobileCamera:true, supportedFormats:formats }), { formatsToSupport:formats, useBarCodeDetectorIfSupported:true });
});

test("desktop POS always uses the complete ZXing format list", () => {
  assert.deepEqual(getPosCameraDecoderConfig({ isMobileCamera:false, supportedFormats:formats }), { formatsToSupport:formats, useBarCodeDetectorIfSupported:false });
});
