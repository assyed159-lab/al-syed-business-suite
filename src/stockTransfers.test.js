import test from "node:test";
import assert from "node:assert/strict";
import {
  commitCloudStockTransfer,
  getCloudStockTransfers
} from "./supabase.js";

const SESSION_KEY = "alsyed_suite_supabase_session";
const adminSession = {
  access_token: "stock-transfer-admin-token",
  business_id: "business-123",
  role: "admin",
  business_role: "admin",
  offline: false,
  user: { id: "user-123" }
};
const idempotencyKey = "50000000-0000-4000-8000-000000000001";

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

function restoreGlobals(oldStorage, oldFetch) {
  globalThis.fetch = oldFetch;
  if (oldStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = oldStorage;
}

test("business admin commits a cloud stock transfer with the scoped idempotency key", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let call;
  installSession(adminSession);
  globalThis.fetch = async (url, options) => {
    call = {
      url: String(url),
      method: options.method,
      authorization: options.headers.get("Authorization"),
      body: JSON.parse(options.body)
    };
    return new Response(JSON.stringify({
      success: true,
      replayed: false,
      transfer_id: "transfer-1",
      source_new_quantity: 8.999,
      destination_new_quantity: 1.001
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const result = await commitCloudStockTransfer({
      sourceBranchId: "source-1",
      destinationBranchId: "destination-1",
      productId: "product-1",
      quantity: 1.001,
      note: "Shop transfer",
      idempotencyKey
    });
    assert.equal(result.transfer_id, "transfer-1");
    assert.equal(call.method, "POST");
    assert.ok(call.url.endsWith("/rpc/commit_stock_transfer"));
    assert.equal(call.authorization, "Bearer stock-transfer-admin-token");
    assert.equal(call.body.p_business_id, "business-123");
    assert.equal(call.body.p_quantity, 1.001);
    assert.equal(call.body.p_idempotency_key, idempotencyKey);
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});

test("staff cannot read or commit stock transfers", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let calls = 0;
  installSession({ ...adminSession, business_role: "staff" });
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("{}", { status: 200 });
  };

  try {
    await assert.rejects(getCloudStockTransfers(), /business admin/);
    await assert.rejects(commitCloudStockTransfer({
      sourceBranchId: "source-1",
      destinationBranchId: "destination-1",
      productId: "product-1",
      quantity: 1,
      idempotencyKey
    }), /business admin/);
    assert.equal(calls, 0);
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});

test("stock transfer rejects invalid idempotency keys before network access", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let calls = 0;
  installSession(adminSession);
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("{}", { status: 200 });
  };

  try {
    await assert.rejects(commitCloudStockTransfer({
      sourceBranchId: "source-1",
      destinationBranchId: "destination-1",
      productId: "product-1",
      quantity: 1,
      idempotencyKey: "not-a-uuid"
    }), /Secure transfer request key/);
    assert.equal(calls, 0);
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});

test("cloud stock transfer history maps branch, product and quantity fields", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let url = "";
  installSession(adminSession);
  globalThis.fetch = async requestUrl => {
    url = String(requestUrl);
    return new Response(JSON.stringify([{
      id: "transfer-1",
      source_branch_id: "source-1",
      destination_branch_id: "destination-1",
      source_product_id: "product-source",
      destination_product_id: "product-destination",
      product_name: "Test Product",
      product_code: "ITEM-001",
      quantity: "2.500",
      source_previous_quantity: "10.000",
      source_new_quantity: "7.500",
      destination_previous_quantity: "0.000",
      destination_new_quantity: "2.500",
      note: "Move stock",
      created_at: "2026-12-22T10:00:00Z"
    }]), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const rows = await getCloudStockTransfers();
    assert.ok(url.includes("/stock_transfers?select=*&business_id=eq.business-123"));
    assert.equal(rows[0].sourceBranchId, "source-1");
    assert.equal(rows[0].destinationBranchId, "destination-1");
    assert.equal(rows[0].quantity, 2.5);
    assert.equal(rows[0].productCode, "ITEM-001");
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});
