import test from "node:test";
import assert from "node:assert/strict";
import { readRequestBodyLimited } from "../supabase/functions/business-branding-logo/readRequestBodyLimited.js";

function makeRequest(chunks, headers = {}) {
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      controller.close();
    }
  });
  return { headers: new Headers(headers), body: stream };
}

test("bounded reader accepts a request exactly at the configured limit", async () => {
  const body = await readRequestBodyLimited(makeRequest([[1, 2], [3, 4]]), 4);
  assert.deepEqual([...body], [1, 2, 3, 4]);
});

test("bounded reader rejects a chunked body that exceeds the limit", async () => {
  await assert.rejects(
    readRequestBodyLimited(makeRequest([[1, 2], [3, 4, 5]]), 4),
    RangeError
  );
});

test("bounded reader rejects an oversized declared content length before reading", async () => {
  await assert.rejects(
    readRequestBodyLimited(makeRequest([[1]], { "content-length": "500" }), 4),
    RangeError
  );
});

test("bounded reader rejects malformed content length", async () => {
  await assert.rejects(
    readRequestBodyLimited(makeRequest([[1]], { "content-length": "4x" }), 4),
    TypeError
  );
});
