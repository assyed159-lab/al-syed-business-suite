import test from "node:test";
import assert from "node:assert/strict";
import {
  getCloudBusinessSettings,
  saveCloudBusinessSettings
} from "./supabase.js";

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

const adminSession = {
  access_token: "settings-admin-token",
  business_id: "business-123",
  role: "admin",
  business_role: "admin",
  offline: false,
  user: { id: "user-123" }
};

function restoreGlobals(oldStorage, oldFetch) {
  globalThis.fetch = oldFetch;
  if (oldStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = oldStorage;
}

test("business settings load from the current business with the signed-in token", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let call;
  installSession(adminSession);
  globalThis.fetch = async (url, options) => {
    call = { url: String(url), authorization: options.headers.get("Authorization") };
    return new Response(JSON.stringify([{
      business_name: "HS Jewelers",
      phone: "03001234567",
      address: "Karachi",
      currency: "PKR",
      date_format: "DD/MM/YYYY",
      invoice_footer: "Thank you",
      receipt_message: "Visit again",
      pos_tax_enabled: true,
      pos_tax_rate: 18,
      pos_tax_label: "GST",
      pos_tax_mode: "inclusive"
    }]), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const result = await getCloudBusinessSettings();
    assert.deepEqual(result, {
      businessName: "HS Jewelers",
      phone: "03001234567",
      address: "Karachi",
      currency: "PKR",
      dateFormat: "DD/MM/YYYY",
      invoiceFooter: "Thank you",
      receiptMessage: "Visit again",
      taxEnabled: true,
      taxRate: 18,
      taxLabel: "GST",
      taxMode: "inclusive"
    });
    assert.ok(call.url.includes("/business_settings?select=*&business_id=eq.business-123"));
    assert.equal(call.authorization, "Bearer settings-admin-token");
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});

test("missing cloud profile preserves cached optional settings during first migration", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  const calls = [];
  installSession(adminSession);
  globalThis.fetch = async url => {
    calls.push(String(url));
    return new Response(JSON.stringify(calls.length === 1 ? [] : [{ name: "HS Jewelers" }]), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    const result = await getCloudBusinessSettings();
    assert.equal(result.businessName, "HS Jewelers");
    assert.equal(result.phone, null);
    assert.equal(result.address, null);
    assert.equal(result.currency, null);
    assert.equal(result.dateFormat, null);
    assert.equal(result.invoiceFooter, null);
    assert.equal(result.receiptMessage, null);
    assert.equal(result.taxEnabled, false);
    assert.equal(result.taxRate, 0);
    assert.equal(result.taxLabel, "Tax");
    assert.equal(result.taxMode, "exclusive");
    assert.equal(calls.length, 2);
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});

test("business settings save uses a business-scoped upsert and admin token", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let call;
  installSession(adminSession);
  globalThis.fetch = async (url, options) => {
    call = {
      url: String(url),
      method: options.method,
      authorization: options.headers.get("Authorization"),
      prefer: options.headers.get("Prefer"),
      body: JSON.parse(options.body)
    };
    return new Response(JSON.stringify([{
      business_id: "business-123",
      business_name: call.body.business_name,
      phone: call.body.phone,
      address: call.body.address,
      currency: call.body.currency,
      date_format: call.body.date_format,
      invoice_footer: call.body.invoice_footer,
      receipt_message: call.body.receipt_message,
      pos_tax_enabled: call.body.pos_tax_enabled,
      pos_tax_rate: call.body.pos_tax_rate,
      pos_tax_label: call.body.pos_tax_label,
      pos_tax_mode: call.body.pos_tax_mode
    }]), { status: 201, headers: { "Content-Type": "application/json" } });
  };

  try {
    const result = await saveCloudBusinessSettings({
      businessName: "HS Jewelers",
      phone: "03001234567",
      address: "Karachi",
      currency: "PKR",
      dateFormat: "DD/MM/YYYY",
      invoiceFooter: "Thank you",
      receiptMessage: "Visit again",
      taxEnabled: true,
      taxRate: 18,
      taxLabel: "GST",
      taxMode: "inclusive"
    });
    assert.equal(result.businessName, "HS Jewelers");
    assert.equal(result.taxEnabled, true);
    assert.equal(result.taxRate, 18);
    assert.equal(result.taxLabel, "GST");
    assert.equal(result.taxMode, "inclusive");
    assert.equal(call.method, "POST");
    assert.ok(call.url.endsWith("/business_settings?on_conflict=business_id"));
    assert.equal(call.authorization, "Bearer settings-admin-token");
    assert.match(call.prefer, /resolution=merge-duplicates/);
    assert.equal(call.body.business_id, "business-123");
    assert.equal(call.body.currency, "PKR");
    assert.equal(call.body.pos_tax_enabled, true);
    assert.equal(call.body.pos_tax_rate, 18);
    assert.equal(call.body.pos_tax_label, "GST");
    assert.equal(call.body.pos_tax_mode, "inclusive");
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});

test("staff cannot save business settings", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let calls = 0;
  installSession({ ...adminSession, role: "staff", business_role: "staff" });
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("[]", { status: 200 });
  };

  try {
    await assert.rejects(
      saveCloudBusinessSettings({ businessName: "Changed" }),
      /sirf business admin/
    );
    assert.equal(calls, 0);
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});

test("unsupported currency is rejected before sending a database request", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let calls = 0;
  installSession(adminSession);
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("[]", { status: 200 });
  };

  try {
    await assert.rejects(
      saveCloudBusinessSettings({ businessName: "Shop", currency: "INVALID" }),
      /Selected currency supported/
    );
    assert.equal(calls, 0);
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});

test("invalid POS tax settings are rejected before sending a database request", async () => {
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  let calls = 0;
  installSession(adminSession);
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("[]", { status: 200 });
  };

  try {
    await assert.rejects(
      saveCloudBusinessSettings({ businessName: "Shop", taxEnabled: true, taxRate: 101, taxLabel: "GST" }),
      /Tax rate 0 se 100/
    );
    assert.equal(calls, 0);
  } finally {
    restoreGlobals(oldStorage, oldFetch);
  }
});
