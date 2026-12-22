import test from "node:test";
import assert from "node:assert/strict";
import { getCloudBusinessBackup } from "./supabase.js";

const SESSION_KEY = "alsyed_suite_supabase_session";

function installSession(session) {
  const values = new Map([[SESSION_KEY, JSON.stringify(session)]]);
  globalThis.localStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); },
    key(index) { return [...values.keys()][index] ?? null; },
    get length() { return values.size; }
  };
}

test("cloud backup reads only the current business and group with the session token", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  const calls = [];

  installSession({
    access_token: "test-access-token",
    business_id: "business-123",
    business_name: "Test Shop",
    group_id: "group-123",
    role: "admin",
    business_role: "admin",
    offline: false
  });

  globalThis.fetch = async (url, options) => {
    calls.push({
      url: String(url),
      authorization: options.headers.get("Authorization"),
      method: options.method || "GET",
      body: options.body ? JSON.parse(options.body) : null
    });
    return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const result = await getCloudBusinessBackup();
    assert.equal(result.business.id, "business-123");
    assert.equal(result.business.groupId, "group-123");
    assert.ok(Object.keys(result.data).includes("sales"));
    assert.ok(Object.keys(result.data).includes("products"));
    assert.ok(Object.keys(result.data).includes("stock_transfers"));
    assert.ok(Object.keys(result.data).includes("supplier_payments"));
    assert.ok(Object.keys(result.data).includes("business_members"));
    assert.equal(Object.keys(result.data).includes("business_group_members"), false);
    assert.equal(result.totalRecords, 0);
    assert.ok(calls.length >= 30);
    assert.ok(calls.every(call => call.authorization === "Bearer test-access-token"));
    assert.ok(calls.some(call => call.url.includes("/businesses?select=*&id=eq.business-123")));
    assert.ok(calls.some(call => call.url.includes("/sales?select=*&business_id=eq.business-123")));
    const legacyPaymentsCall = calls.find(call =>
      call.url.endsWith("/rest/v1/rpc/export_legacy_supplier_payments_for_backup")
    );
    assert.ok(legacyPaymentsCall, "legacy supplier payments must use the admin-scoped RPC");
    assert.equal(legacyPaymentsCall.method, "POST");
    assert.deepEqual(legacyPaymentsCall.body, {
      p_business_id: "business-123",
      p_limit: 500,
      p_offset: 0
    });
    assert.equal(calls.some(call => call.url.includes("/supplier_payments?select=")), false);

    const requests = calls.map(call => new URL(call.url));
    const branchMembershipRequest = requests.find(url => url.pathname.endsWith("/branch_memberships"));
    const businessSettingsRequest = requests.find(url => url.pathname.endsWith("/business_settings"));
    assert.equal(branchMembershipRequest?.searchParams.get("order"), "branch_id.asc,user_id.asc");
    assert.equal(businessSettingsRequest?.searchParams.get("order"), "business_id.asc");
  } finally {
    globalThis.fetch = oldFetch;
    if (oldStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldStorage;
  }
});

test("cloud backup rejects staff and offline sessions before querying tables", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = async () => {
    calls += 1;
    return new Response("[]", { status: 200 });
  };

  try {
    installSession({
      access_token: "staff-token",
      business_id: "business-123",
      role: "admin",
      business_role: "staff",
      offline: false
    });
    await assert.rejects(getCloudBusinessBackup(), /sirf business admin/);

    installSession({
      access_token: "admin-token",
      business_id: "business-123",
      role: "admin",
      business_role: "admin",
      offline: true
    });
    await assert.rejects(getCloudBusinessBackup(), /online Supabase login/);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldStorage;
  }
});
