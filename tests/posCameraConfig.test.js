import test from "node:test";
import assert from "node:assert/strict";
import { getPosCameraDecoderConfig } from "../src/posCameraConfig.js";

const formats = { QR_CODE: "qr", EAN_13: "ean13", EAN_8: "ean8", CODE_128: "code128", CODE_39: "code39", AZTEC: "aztec" };
const entries = [[formats.QR_CODE,"qr_code"],[formats.EAN_13,"ean_13"],[formats.EAN_8,"ean_8"],[formats.CODE_128,"code_128"],[formats.CODE_39,"code_39"],[formats.AZTEC,"aztec"]];
const allFormats = Object.values(formats);

test("mobile POS keeps its existing full format list and native decoder preference", () => {
  assert.deepEqual(getPosCameraDecoderConfig({ isMobileCamera:true, supportedFormats:allFormats, formatEntries:entries, qrCodeFormat:formats.QR_CODE }), { formatsToSupport:allFormats, useBarCodeDetectorIfSupported:true });
});

test("desktop uses only browser-supported QR and retail barcode formats", () => {
  assert.deepEqual(getPosCameraDecoderConfig({ isMobileCamera:false, supportedFormats:allFormats, nativeSupportedFormats:["qr_code","ean_13","code_128"], formatEntries:entries, qrCodeFormat:formats.QR_CODE }), { formatsToSupport:[formats.QR_CODE,formats.EAN_13,formats.CODE_128], useBarCodeDetectorIfSupported:true });
});

test("desktop falls back to the full ZXing list without native QR and retail support", () => {
  for (const nativeSupportedFormats of [["ean_13","code_128"],["qr_code"]]) {
    assert.deepEqual(getPosCameraDecoderConfig({ isMobileCamera:false, supportedFormats:allFormats, nativeSupportedFormats, formatEntries:entries, qrCodeFormat:formats.QR_CODE }), { formatsToSupport:allFormats, useBarCodeDetectorIfSupported:false });
  }
});
