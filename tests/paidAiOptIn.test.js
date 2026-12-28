import test from "node:test";
import assert from "node:assert/strict";
import { resolvePaidAiProviderConfig } from "../supabase/functions/business-agent/aiProviderConfig.js";

test("paid AI remains disabled when the opt-in flag is missing", () => {
  assert.equal(resolvePaidAiProviderConfig({ apiKey: "secret-key" }), null);
});

test("paid AI remains disabled when the opt-in flag is false", () => {
  assert.equal(resolvePaidAiProviderConfig({ enabled: "false", apiKey: "secret-key" }), null);
});

test("paid AI requires the exact explicit true value", () => {
  assert.equal(resolvePaidAiProviderConfig({ enabled: "TRUE", apiKey: "secret-key" }), null);
  assert.equal(resolvePaidAiProviderConfig({ enabled: "1", apiKey: "secret-key" }), null);
});

test("paid AI remains disabled when no provider key is configured", () => {
  assert.equal(resolvePaidAiProviderConfig({ enabled: "true" }), null);
  assert.equal(resolvePaidAiProviderConfig({ enabled: "true", apiKey: "  " }), null);
});

test("paid AI configuration is returned only after explicit opt-in and a key", () => {
  assert.deepEqual(
    resolvePaidAiProviderConfig({ enabled: "true", apiKey: " secret-key ", model: " custom-model " }),
    { apiKey: "secret-key", model: "custom-model" }
  );
});

test("the default model is selected only for explicitly enabled paid AI", () => {
  assert.deepEqual(
    resolvePaidAiProviderConfig({ enabled: "true", apiKey: "secret-key" }),
    { apiKey: "secret-key", model: "gpt-4o-mini" }
  );
});
