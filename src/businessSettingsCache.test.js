import test from "node:test";
import assert from "node:assert/strict";
import {
  businessSettingsCacheKey,
  readBusinessSettingsCache,
  writeBusinessSettingsCache
} from "./businessSettingsCache.js";

function createStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}

test("business settings cache keys are isolated by business identity", () => {
  assert.equal(businessSettingsCacheKey("business-a"), "alsyed_suite_business_settings_business-a");
  assert.notEqual(businessSettingsCacheKey("business-a"), businessSettingsCacheKey("business-b"));
  assert.equal(businessSettingsCacheKey(""), "");
});

test("settings saved for one business never appear in another business cache", () => {
  const storage = createStorage();
  const defaults = { businessName: "Default", phone: "", currency: "PKR" };
  writeBusinessSettingsCache(storage, "business-a", {
    businessName: "Shop A", phone: "03000000000", currency: "PKR"
  });
  assert.deepEqual(readBusinessSettingsCache(storage, "business-a", defaults), {
    businessName: "Shop A", phone: "03000000000", currency: "PKR"
  });
  assert.deepEqual(readBusinessSettingsCache(storage, "business-b", defaults), defaults);
});

test("invalid and missing business caches safely use defaults", () => {
  const storage = createStorage();
  const defaults = { businessName: "Default", phone: "" };
  storage.setItem("alsyed_suite_business_settings_business-a", "{broken");
  assert.deepEqual(readBusinessSettingsCache(storage, "business-a", defaults), defaults);
  assert.deepEqual(readBusinessSettingsCache(storage, "", defaults), defaults);
  assert.throws(() => writeBusinessSettingsCache(storage, "", defaults), /Business identity/);
});
