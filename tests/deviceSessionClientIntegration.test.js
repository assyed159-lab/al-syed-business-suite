import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyDeviceSessionTokenHeader } from "../src/deviceSessionUtils.js";

const tokenA = "a".repeat(64);
const tokenB = "b".repeat(64);

test("device token is attached once while preserving Supabase client information", () => {
  const headers = new Headers({ "x-client-info": "al-syed-business-suite; app-version=1" });
  applyDeviceSessionTokenHeader(headers, tokenA, "/rest/v1/sales");
  assert.equal(headers.get("x-client-info"), `al-syed-business-suite; app-version=1; device-token=${tokenA}`);
});

test("device token refresh replaces a stale header instead of duplicating it", () => {
  const headers = new Headers({ "x-client-info": `client; device-token=${tokenA}; app-version=1` });
  applyDeviceSessionTokenHeader(headers, tokenB, "/rest/v1/products");
  assert.equal(headers.get("x-client-info"), `client; app-version=1; device-token=${tokenB}`);
  assert.equal((headers.get("x-client-info").match(/device-token=/g) || []).length, 1);
});

test("auth endpoints never receive a device session token, including stale caller headers", () => {
  const headers = new Headers({ "x-client-info": `client; device-token=${tokenA}; app-version=1` });
  applyDeviceSessionTokenHeader(headers, tokenB, "/auth/v1/user");
  assert.equal(headers.get("x-client-info"), "client; app-version=1");
  assert.equal(headers.get("x-client-info").includes("device-token="), false);
});

test("requests without an enrolled token do not invent device credentials", () => {
  const headers = new Headers({ "x-client-info": "client" });
  applyDeviceSessionTokenHeader(headers, "", "/rest/v1/sales");
  assert.equal(headers.get("x-client-info"), "client");
});

test("all online business-session entry points enroll before persisting the session", async () => {
  const source = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
  assert.match(source, /applyDeviceSessionTokenHeader\(headers, currentDeviceToken, path\)/);
  assert.match(source, /await ensureBusinessDeviceEnrollment\(nextSession, targetId\);/);
  assert.match(source, /await ensureBusinessDeviceEnrollment\(session, profile\.business_id\);/);
  assert.match(source, /await ensureBusinessDeviceEnrollment\(restored, profile\.business_id\);/);
  assert.match(source, /saveDeviceTokenForBusiness\(businessId, result\.token\)/);
});
