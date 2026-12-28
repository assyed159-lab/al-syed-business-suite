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
    assert.deepEqual(Object.keys(result.data).sort(), [
      "businesses",
      "business_members",
      "branch_memberships",
      "branches",
      "business_settings",
      "cash_ledger_entries",
      "cash_register_closings",
      "cash_register_transactions",
      "customer_store_credit_transactions",
      "customer_store_credits",
      "customers",
      "expenses",
      "product_categories",
      "products",
      "purchase_items",
      "purchases",
      "sale_items",
      "sale_payments",
      "sales",
      "sales_exchange_items",
      "sales_exchanges",
      "sales_return_items",
      "sales_returns",
      "stock_movements",
      "stock_transfers",
      "supplier_payment_allocations",
      "supplier_payment_events",
      "supplier_payments",
      "suppliers",
      "voucher_redemptions",
      "vouchers"
    ].sort());
    assert.equal(calls.length, 31);
    assert.ok(calls.every(call => call.authorization === "Bearer test-access-token"));
    assert.ok(calls.some(call => call.url.includes("/businesses?select=*&id=eq.business-123")));
    assert.ok(calls.some(call => call.url.includes("/sales?select=*&business_id=eq.business-123")));
    const customersCall = calls.find(call => call.url.includes("/customers?select="));
    assert.ok(customersCall, "customer profiles must remain in the cloud backup");
    const customerSelect = new URL(customersCall.url).searchParams.get("select");
    assert.equal(customerSelect, "id,business_id,branch_id,name,phone,address,membership,notes,created_at");
    assert.equal(customerSelect.includes("loyalty_points"), false);
    assert.equal(customerSelect.includes("idempotency_key"), false);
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


test("cloud backup paginates a final partial page instead of truncating records", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  const calls = [];
  installSession({
    access_token: "test-access-token",
    business_id: "business-123",
    business_name: "Test Shop",
    role: "admin",
    business_role: "admin",
    offline: false
  });

  globalThis.fetch = async (url, options) => {
    const parsed = new URL(String(url));
    calls.push(parsed);
    if (parsed.pathname.endsWith("/businesses")) {
      const offset = Number(parsed.searchParams.get("offset") || 0);
      const rows = offset === 0
        ? Array.from({ length: 500 }, (_, index) => ({ id: `business-row-${index}` }))
        : [{ id: "business-row-500" }];
      return new Response(JSON.stringify(rows), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const result = await getCloudBusinessBackup();
    assert.equal(result.data.businesses.length, 501);
    assert.equal(result.totalRecords, 501);
    assert.deepEqual(
      calls.filter(url => url.pathname.endsWith("/businesses")).map(url => url.searchParams.get("offset")),
      ["0", "500"]
    );
  } finally {
    globalThis.fetch = oldFetch;
    if (oldStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldStorage;
  }
});

test("cloud backup fails closed rather than silently truncating a table above 50,000 rows", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  const businessOffsets = [];
  installSession({
    access_token: "test-access-token",
    business_id: "business-123",
    business_name: "Test Shop",
    role: "admin",
    business_role: "admin",
    offline: false
  });

  globalThis.fetch = async url => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith("/businesses")) {
      const offset = Number(parsed.searchParams.get("offset") || 0);
      businessOffsets.push(offset);
      const rows = offset === 50000
        ? [{ id: "overflow-row" }]
        : Array.from({ length: 500 }, (_, index) => ({ id: `business-row-${offset + index}` }));
      return new Response(JSON.stringify(rows), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    await assert.rejects(
      getCloudBusinessBackup(),
      /businesses 50,000 records se bari hai/
    );
    assert.equal(businessOffsets.length, 101);
    assert.equal(businessOffsets[0], 0);
    assert.equal(businessOffsets[100], 50000);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldStorage;
  }
});
