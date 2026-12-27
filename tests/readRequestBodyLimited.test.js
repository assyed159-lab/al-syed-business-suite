import test from "node:test";
import assert from "node:assert/strict";
import { readRequestBodyLimited } from "../supabase/functions/business-branding-logo/readRequestBodyLimited.js";

test("accepts a streamed request body at the exact byte limit", async () => {
  const request = new Request("https://example.test/upload", {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: new Uint8Array([1, 2, 3, 4])
  });
  assert.deepEqual(await readRequestBodyLimited(request, 4), new Uint8Array([1, 2, 3, 4]));
});

test("rejects an oversized declared Content-Length before reading the body", async () => {
  const request = new Request("https://example.test/upload", {
    method: "POST",
    headers: { "content-length": "9" },
    body: new Uint8Array([1, 2, 3])
  });
  await assert.rejects(readRequestBodyLimited(request, 4), RangeError);
});

test("rejects chunked or streamed bodies that exceed the limit", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      controller.enqueue(new Uint8Array([4, 5, 6]));
    },
    cancel() {
      cancelled = true;
    }
  });
  const request = new Request("https://example.test/upload", {
    method: "POST",
    body,
    duplex: "half"
  });
  await assert.rejects(readRequestBodyLimited(request, 5), RangeError);
  assert.equal(cancelled, true);
});

test("rejects malformed Content-Length and invalid limits", async () => {
  const request = new Request("https://example.test/upload", {
    method: "POST",
    headers: { "content-length": "5bytes" },
    body: new Uint8Array([1])
  });
  await assert.rejects(readRequestBodyLimited(request, 10), TypeError);
  await assert.rejects(readRequestBodyLimited(new Request("https://example.test/upload"), -1), TypeError);
});

test("returns an empty byte array for a request without a body", async () => {
  assert.deepEqual(
    await readRequestBodyLimited(new Request("https://example.test/upload"), 10),
    new Uint8Array(0)
  );
});
