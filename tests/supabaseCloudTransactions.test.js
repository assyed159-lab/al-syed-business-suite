import test from "node:test";
import assert from "node:assert/strict";
import {
  commitPosSale,
  commitOfflinePosSale,
  commitPurchase,
  commitCustomerProfile,
  commitCustomerPayment,
  commitSupplierPayment
} from "../src/supabase.js";

const BUSINESS_ID = "123e4567-e89b-42d3-a456-426614174002";
const IDEMPOTENCY_KEY = "123e4567-e89b-42d3-a456-426614174001";
const SESSION_KEY = "alsyed_suite_supabase_session";

function installCloudMocks({ session = {}, responseBody = { success: true }, status = 200 } = {}) {
  const previousStorage = globalThis.localStorage;
  const previousFetch = globalThis.fetch;
  const values = new Map([[SESSION_KEY, JSON.stringify(session)]]);
  const calls = [];

  globalThis.localStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify(responseBody), {
      status,
      headers: { "Content-Type": "application/json" }
    });
  };

  return {
    calls,
    restore() {
      globalThis.fetch = previousFetch;
      if (previousStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = previousStorage;
    }
  };
}

const onlineSession = {
  access_token: "test-user-access-token",
  business_id: BUSINESS_ID,
  user: { id: "test-user-id" },
  offline: false
};

const transaction = {
  businessId: BUSINESS_ID,
  idempotencyKey: IDEMPOTENCY_KEY,
  payload: {
    branch_id: "123e4567-e89b-42d3-a456-426614174003",
    items: [{ product_id: "123e4567-e89b-42d3-a456-426614174004", quantity: 1 }]
  }
};

test("POS checkout sends the authenticated RPC request and returns the database result", async () => {
  const mocks = installCloudMocks({
    session: onlineSession,
    responseBody: { success: true, sale_id: "sale-1", invoice_number: "INV-1" }
  });

  try {
    const result = await commitPosSale(transaction);
    assert.deepEqual(result, { success: true, sale_id: "sale-1", invoice_number: "INV-1" });
    assert.equal(mocks.calls.length, 1);
    const [{ url, options }] = mocks.calls;
    assert.equal(url, "https://aislofgcolnmkredddab.supabase.co/rest/v1/rpc/commit_pos_sale");
    assert.equal(options.method, "POST");
    assert.equal(options.headers.get("Authorization"), "Bearer test-user-access-token");
    assert.ok(options.headers.get("apikey"));
    assert.equal(options.headers.get("Content-Type"), "application/json");
    assert.deepEqual(JSON.parse(options.body), {
      p_business_id: BUSINESS_ID,
      p_idempotency_key: IDEMPOTENCY_KEY,
      p_payload: transaction.payload
    });
  } finally {
    mocks.restore();
  }
});

test("purchase, customer profile, customer payment, and supplier payment use their matching RPCs", async () => {
  const mocks = installCloudMocks({ session: onlineSession });

  try {
    await commitPurchase(transaction);
    await commitCustomerProfile(transaction);
    await commitCustomerPayment(transaction);
    await commitSupplierPayment(transaction);

    assert.deepEqual(
      mocks.calls.map(call => call.url.split("/").pop()),
      [
        "commit_purchase",
        "commit_customer_profile",
        "commit_customer_payment",
        "commit_supplier_payment"
      ]
    );
    for (const call of mocks.calls) {
      assert.equal(call.options.method, "POST");
      assert.equal(call.options.headers.get("Authorization"), "Bearer test-user-access-token");
      assert.deepEqual(JSON.parse(call.options.body), {
        p_business_id: BUSINESS_ID,
        p_idempotency_key: IDEMPOTENCY_KEY,
        p_payload: transaction.payload
      });
    }
  } finally {
    mocks.restore();
  }
});

test("cloud transaction RPCs reject offline or missing-auth sessions before network access", async () => {
  for (const session of [
    { ...onlineSession, offline: true },
    { ...onlineSession, access_token: "" },
    { ...onlineSession, user: null }
  ]) {
    const mocks = installCloudMocks({ session });
    try {
      await assert.rejects(commitPosSale(transaction), /online Supabase login/);
      assert.equal(mocks.calls.length, 0);
    } finally {
      mocks.restore();
    }
  }
});

test("cloud transaction RPCs reject a business ID that differs from the signed-in business", async () => {
  const mocks = installCloudMocks({ session: onlineSession });
  try {
    await assert.rejects(
      commitPurchase({
        ...transaction,
        businessId: "123e4567-e89b-42d3-a456-426614174099"
      }),
      /current login se match nahi karta/
    );
    assert.equal(mocks.calls.length, 0);
  } finally {
    mocks.restore();
  }
});

test("cloud transaction RPCs reject malformed database confirmations and surface server errors", async () => {
  const malformed = installCloudMocks({ session: onlineSession, responseBody: [] });
  try {
    await assert.rejects(commitPosSale(transaction), /valid transaction confirmation/);
  } finally {
    malformed.restore();
  }

  const failed = installCloudMocks({
    session: onlineSession,
    responseBody: { message: "Branch create permission required" },
    status: 403
  });
  try {
    await assert.rejects(commitPurchase(transaction), /Branch create permission required/);
  } finally {
    failed.restore();
  }
});


test("offline POS replay calls only the dedicated guarded RPC with cached expected prices", async () => {
  const mocks = installCloudMocks({
    session: onlineSession,
    responseBody: { success: true, sale_id: "offline-sale-1", invoice_number: "INV-OFF-1" }
  });
  const offlineTransaction = {
    ...transaction,
    payload: {
      ...transaction.payload,
      items: [{
        product_id: "123e4567-e89b-42d3-a456-426614174004",
        quantity: 1.25,
        expected_unit_price: 99.99
      }]
    }
  };

  try {
    const result = await commitOfflinePosSale(offlineTransaction);
    assert.deepEqual(result, {
      success: true, sale_id: "offline-sale-1", invoice_number: "INV-OFF-1"
    });
    assert.equal(mocks.calls.length, 1);
    const [{ url, options }] = mocks.calls;
    assert.equal(
      url,
      "https://aislofgcolnmkredddab.supabase.co/rest/v1/rpc/commit_offline_pos_sale"
    );
    assert.equal(options.method, "POST");
    assert.equal(options.headers.get("Authorization"), "Bearer test-user-access-token");
    assert.deepEqual(JSON.parse(options.body), {
      p_business_id: BUSINESS_ID,
      p_idempotency_key: IDEMPOTENCY_KEY,
      p_payload: offlineTransaction.payload
    });
  } finally {
    mocks.restore();
  }
});

test("offline POS RPC adapter rejects missing, negative, over-precision prices and vouchers before network access", async () => {
  const invalidPayloads = [
    { items: [{ product_id: "p1", quantity: 1 }] },
    { items: [{ product_id: "p1", quantity: 1, expected_unit_price: -1 }] },
    { items: [{ product_id: "p1", quantity: 1, expected_unit_price: 1.001 }] },
    { items: [{ product_id: "p1", quantity: 1, expected_unit_price: 1 }], voucher_code: "SAVE10" }
  ];

  for (const payload of invalidPayloads) {
    const mocks = installCloudMocks({ session: onlineSession });
    try {
      await assert.rejects(
        commitOfflinePosSale({ ...transaction, payload }),
        /expected price|voucher redemption/
      );
      assert.equal(mocks.calls.length, 0);
    } finally {
      mocks.restore();
    }
  }
});
