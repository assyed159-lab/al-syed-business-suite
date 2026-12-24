import test from "node:test";
import assert from "node:assert/strict";
import { readRasterDimensions, isSafeLogoDimensions } from "../supabase/functions/business-branding-logo/logoImageHeader.js";

test("PNG header dimensions are read before any image decoder allocation", () => {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  new DataView(bytes.buffer).setUint32(16, 640, false);
  new DataView(bytes.buffer).setUint32(20, 480, false);
  assert.deepEqual(readRasterDimensions(bytes, "image/png"), { width: 640, height: 480 });
});

test("JPEG SOF dimensions are parsed across marker segments", () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00]);
  assert.deepEqual(readRasterDimensions(bytes, "image/jpeg"), { width: 640, height: 480 });
});

test("WebP extended header dimensions are parsed", () => {
  const bytes = new Uint8Array(30);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  bytes.set(new TextEncoder().encode("VP8X"), 12);
  new DataView(bytes.buffer).setUint32(16, 10, true);
  bytes[24] = 0x7f;
  bytes[25] = 0x01;
  bytes[26] = 0x00;
  bytes[27] = 0xdf;
  bytes[28] = 0x00;
  bytes[29] = 0x00;
  assert.deepEqual(readRasterDimensions(bytes, "image/webp"), { width: 384, height: 224 });
});

test("header parser rejects MIME mismatches, malformed inputs, and decompression-bomb dimensions", () => {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  new DataView(bytes.buffer).setUint32(16, 50000, false);
  new DataView(bytes.buffer).setUint32(20, 50000, false);
  assert.equal(readRasterDimensions(bytes, "image/jpeg"), null);
  assert.equal(readRasterDimensions(bytes, "image/svg+xml"), null);
  assert.equal(isSafeLogoDimensions(readRasterDimensions(bytes, "image/png")), false);
  assert.equal(readRasterDimensions(new Uint8Array([1, 2, 3]), "image/png"), null);
  assert.equal(isSafeLogoDimensions({ width: 0, height: 10 }), false);
});

test("small WebP lossless headers are accepted without requiring extended-header length", () => {
  const bytes = new Uint8Array(25);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  bytes.set(new TextEncoder().encode("VP8L"), 12);
  new DataView(bytes.buffer).setUint32(16, 5, true);
  bytes[20] = 0x2f;
  bytes[21] = 9;
  bytes[22] = 0;
  bytes[23] = 9;
  bytes[24] = 0;
  assert.deepEqual(readRasterDimensions(bytes, "image/webp"), { width: 10, height: 37 });
});
