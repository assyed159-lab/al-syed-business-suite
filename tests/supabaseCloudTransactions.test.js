import test from "node:test";
import assert from "node:assert/strict";
import {
  commitPosSale,
  commitPurchase,
  commitCustomerProfile,
  commitCustomerPayment,
  commitSupplierPayment,
  deleteCloudSupplier,
  deleteCloudInventoryCategory,
  createBusinessBranch,
  createCashRegisterRequest,
  reviewCashRegisterRequest,
  createCashOpeningBalance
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



function installSequencedCloudMocks({ session = {}, responses = [] } = {}) {
  const previousStorage = globalThis.localStorage;
  const previousFetch = globalThis.fetch;
  const values = new Map([[SESSION_KEY, JSON.stringify(session)]]);
  const calls = [];
  let index = 0;

  globalThis.localStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    const response = responses[index++] || { body: [], status: 200 };
    return new Response(JSON.stringify(response.body), {
      status: response.status || 200,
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


test("supplier deletion requires a returned row before confirming success", async () => {
  const mocks = installCloudMocks({
    session: onlineSession,
    responseBody: [{ id: "supplier-1" }]
  });
  try {
    const result = await deleteCloudSupplier({
      branchId: "123e4567-e89b-42d3-a456-426614174003",
      supplierId: "supplier-1"
    });
    assert.equal(result, true);
    assert.equal(mocks.calls.length, 1);
    const [{ url, options }] = mocks.calls;
    assert.match(url, /\/rest\/v1\/suppliers\?/);
    assert.equal(options.method, "DELETE");
    assert.equal(options.headers.get("Prefer"), "return=representation");
  } finally {
    mocks.restore();
  }
});

test("supplier deletion does not claim success when RLS or filters return no row", async () => {
  const mocks = installCloudMocks({ session: onlineSession, responseBody: [] });
  try {
    await assert.rejects(
      deleteCloudSupplier({
        branchId: "123e4567-e89b-42d3-a456-426614174003",
        supplierId: "supplier-missing"
      }),
      /Supplier delete confirm nahi hua/
    );
    assert.equal(mocks.calls.length, 1);
  } finally {
    mocks.restore();
  }
});


test("category deletion requires a returned row before confirming success", async () => {
  const mocks = installSequencedCloudMocks({
    session: onlineSession,
    responses: [
      { body: [{ id: "category-1" }] },
      { body: [] },
      { body: [{ id: "category-1" }] }
    ]
  });
  try {
    const result = await deleteCloudInventoryCategory("Cosmetics");
    assert.equal(result, true);
    assert.equal(mocks.calls.length, 3);
    const deletion = mocks.calls[2];
    assert.equal(deletion.options.method, "DELETE");
    assert.equal(deletion.options.headers.get("Prefer"), "return=representation");
  } finally {
    mocks.restore();
  }
});

test("category deletion does not claim success when RLS or filters return no row", async () => {
  const mocks = installSequencedCloudMocks({
    session: onlineSession,
    responses: [
      { body: [{ id: "category-1" }] },
      { body: [] },
      { body: [] }
    ]
  });
  try {
    await assert.rejects(
      deleteCloudInventoryCategory("Cosmetics"),
      /Category delete confirm nahi hui/
    );
    assert.equal(mocks.calls.length, 3);
  } finally {
    mocks.restore();
  }
});


test("branch creation requires a returned branch row before confirming success", async () => {
  const mocks = installCloudMocks({
    session: onlineSession,
    responseBody: [{ id: "branch-1", name: "Second Branch" }]
  });
  try {
    const result = await createBusinessBranch({ name: "Second Branch", code: "BR2" });
    assert.equal(result.id, "branch-1");
    const [{ url, options }] = mocks.calls;
    assert.equal(url, "https://aislofgcolnmkredddab.supabase.co/rest/v1/branches");
    assert.equal(options.method, "POST");
    assert.equal(options.headers.get("Prefer"), "return=representation");
  } finally {
    mocks.restore();
  }
});

test("branch creation does not claim success when RLS returns no inserted row", async () => {
  const mocks = installCloudMocks({ session: onlineSession, responseBody: [] });
  try {
    await assert.rejects(
      createBusinessBranch({ name: "Second Branch", code: "BR2" }),
      /Branch create confirm nahi hui/
    );
    assert.equal(mocks.calls.length, 1);
  } finally {
    mocks.restore();
  }
});


test("cash request sends its stable idempotency key to the protected RPC", async () => {
  const mocks = installCloudMocks({
    session: onlineSession,
    responseBody: { success: true, request_id: "request-1", status: "pending", replayed: false }
  });
  try {
    const result = await createCashRegisterRequest({
      transactionType: "cash_in",
      amount: "1250",
      reason: "Petty cash",
      notes: "Front desk",
      branchId: transaction.payload.branch_id,
      idempotencyKey: IDEMPOTENCY_KEY
    });
    assert.equal(result.request_id, "request-1");
    const [{ url, options }] = mocks.calls;
    assert.equal(url, "https://aislofgcolnmkredddab.supabase.co/rest/v1/rpc/create_cash_register_request");
    assert.deepEqual(JSON.parse(options.body), {
      p_business_id: BUSINESS_ID,
      p_branch_id: transaction.payload.branch_id,
      p_idempotency_key: IDEMPOTENCY_KEY,
      p_transaction_type: "cash_in",
      p_amount: 1250,
      p_reason: "Petty cash",
      p_notes: "Front desk"
    });
  } finally {
    mocks.restore();
  }
});

test("cash approval helper refuses success without its approved ledger entry", async () => {
  const mocks = installCloudMocks({
    session: onlineSession,
    responseBody: { success: true, request_id: "request-1", status: "approved", replayed: true }
  });
  try {
    await assert.rejects(
      reviewCashRegisterRequest("request-1", "approved"),
      /approved ledger entry missing/
    );
  } finally {
    mocks.restore();
  }
});

test("cash opening balance reuses the caller's stable idempotency key", async () => {
  const mocks = installCloudMocks({
    session: onlineSession,
    responseBody: { success: true, entry_id: "ledger-opening-1", replayed: false }
  });
  try {
    const result = await createCashOpeningBalance({
      branchId: transaction.payload.branch_id,
      paymentMethod: "cash",
      amount: "5000",
      reference: "Opening",
      idempotencyKey: IDEMPOTENCY_KEY
    });
    assert.equal(result.entry_id, "ledger-opening-1");
    const [{ url, options }] = mocks.calls;
    assert.equal(url, "https://aislofgcolnmkredddab.supabase.co/rest/v1/rpc/create_cash_opening_balance");
    assert.equal(JSON.parse(options.body).p_idempotency_key, IDEMPOTENCY_KEY);
  } finally {
    mocks.restore();
  }
});
