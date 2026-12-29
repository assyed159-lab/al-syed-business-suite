import test from "node:test";
import assert from "node:assert/strict";
import { readJsonBodyLimited } from "./requestBody.js";

test("reads a bounded JSON request body", async () => {
  const request = new Request("https://example.test", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: "hello" })
  });
  assert.deepEqual(await readJsonBodyLimited(request, 100), { message: "hello" });
});

test("rejects an oversized declared content length before parsing", async () => {
  const request = {
    headers: new Headers({ "content-type": "application/json", "content-length": "1000" }),
    body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("{}")); controller.close(); } })
  };
  await assert.rejects(() => readJsonBodyLimited(request, 100), RangeError);
});

test("rejects oversized streamed bodies without content length", async () => {
  const request = {
    headers: new Headers({ "content-type": "application/json" }),
    body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("x".repeat(200))); controller.close(); } })
  };
  await assert.rejects(() => readJsonBodyLimited(request, 100), RangeError);
});

test("rejects non-JSON content types and malformed JSON", async () => {
  const wrongType = new Request("https://example.test", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
  await assert.rejects(() => readJsonBodyLimited(wrongType), TypeError);
  const malformed = new Request("https://example.test", { method: "POST", headers: { "content-type": "application/json" }, body: "{" });
  await assert.rejects(() => readJsonBodyLimited(malformed), SyntaxError);
});
