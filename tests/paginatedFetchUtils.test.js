import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllPages } from "../src/paginatedFetchUtils.js";
import { readFileSync } from "node:fs";

test("fetchAllPages retrieves every page in order", async () => {
  const source = ["a", "b", "c", "d", "e"];
  const calls = [];
  const rows = await fetchAllPages(async ({ offset, limit }) => {
    calls.push({ offset, limit });
    return source.slice(offset, offset + limit);
  }, { pageSize: 2 });

  assert.deepEqual(rows, source);
  assert.deepEqual(calls, [
    { offset: 0, limit: 2 },
    { offset: 2, limit: 2 },
    { offset: 4, limit: 2 }
  ]);
});

test("fetchAllPages handles an empty data set without extra requests", async () => {
  let calls = 0;
  const rows = await fetchAllPages(async () => {
    calls += 1;
    return [];
  }, { pageSize: 3 });
  assert.deepEqual(rows, []);
  assert.equal(calls, 1);
});

test("fetchAllPages rejects invalid sources and page sizes", async () => {
  await assert.rejects(() => fetchAllPages(null), TypeError);
  await assert.rejects(() => fetchAllPages(async () => null), TypeError);
  await assert.rejects(() => fetchAllPages(async () => [], { pageSize: 0 }), RangeError);
});

test("cloud inventory fetches all stock movements in stable ascending pages then returns newest first", () => {
  const source = readFileSync(new URL("../src/supabase.js", import.meta.url), "utf8");
  assert.equal(source.split("fetchAllPages(({ offset, limit })").length - 1, 22);
  assert.match(source, /products\?select=\*&business_id=eq\.\$\{business\}&branch_id=eq\.\$\{branch\}&is_active=eq\.true&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /product_categories\?select=id,name,created_at&business_id=eq\.\$\{business\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /stock_movements\?select=\*&business_id=eq\.\$\{business\}&branch_id=eq\.\$\{branch\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /customers\?select=\$\{customerColumns\}&business_id=eq\.\$\{encodeURIComponent\(session\.business_id\)\}&branch_id=eq\.\$\{encodeURIComponent\(branchId\)\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /const customerColumns = includeFinancials\s*\? "\*"\s*: "id,business_id,branch_id,name,phone,address,membership,notes,created_at,updated_at"/);
  assert.match(source, /vouchers\?select=\*&business_id=eq\.\$\{encodeURIComponent\(session\.business_id\)\}&branch_id=eq\.\$\{encodeURIComponent\(branchId\)\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /suppliers\?select=\*&business_id=eq\.\$\{encodeURIComponent\(session\.business_id\)\}&branch_id=eq\.\$\{encodeURIComponent\(branchId\)\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /movementRows\.slice\(\)\.reverse\(\)/);
  assert.match(source, /categoriesByName = categoryRows\.slice\(\)\.sort/);
  assert.match(source, /localeCompare\(String\(b\.name \|\| \"\"\)\)/);
  assert.match(source, /localeCompare\(String\(b\.code \|\| \"\"\)\)/);
});

test("transaction histories and child records use stable paginated reads", () => {
  const source = readFileSync(new URL("../src/supabase.js", import.meta.url), "utf8");
  assert.match(source, /const batchSize = 100/);
  assert.match(source, /sales\?select=\*&business_id=eq\.[\s\S]*order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /table: "sale_items", foreignKey: "sale_id"/);
  assert.match(source, /table: "sale_payments", foreignKey: "sale_id"/);
  assert.match(source, /table: "customer_store_credit_transactions", foreignKey: "sale_id"/);
  assert.match(source, /table: "sales_return_items", foreignKey: "return_id"/);
  assert.match(source, /table: "sales_exchange_items", foreignKey: "exchange_id"/);
  assert.match(source, /table: "purchase_items", foreignKey: "purchase_id"/);
  assert.match(source, /table: "supplier_payment_allocations", foreignKey: "purchase_id"/);
  assert.match(source, /table: "supplier_payment_events"/);
  assert.match(source, /foreignKey: "payment_event_id"/);
  assert.match(source, /purchaseRows\.sort/);
  assert.match(source, /eventRows\.sort/);
  assert.ok(source.includes("customer_store_credits?select=*&business_id=eq."));
  assert.ok(source.includes("customer_store_credit_transactions?select=*&business_id=eq."));
  assert.ok(source.includes("cash_register_transactions?select=*&business_id=eq."));
  assert.ok(source.includes("stock_transfers?select=*&business_id=eq."));
  assert.ok(source.includes("expenses?select=*&business_id=eq."));
  assert.ok(source.includes("cash_register_closings?select=*&business_id=eq."));
  assert.ok(source.includes("cash_ledger_entries?select=*&business_id=eq."));
  assert.ok(source.includes("support_tickets?select=id,subject,message,status,admin_reply,created_at,updated_at&order=created_at.asc,id.asc"));
  assert.ok(source.includes("support_tickets?select=id,business_id,created_by,requester_name,requester_contact,subject,message,status,admin_reply,created_at,updated_at&order=created_at.asc,id.asc"));
});
