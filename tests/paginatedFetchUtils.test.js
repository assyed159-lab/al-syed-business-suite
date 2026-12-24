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
  assert.equal((source.match(/fetchAllPages\(\(\{ offset, limit \}\)/g) || []).length, 7);
  assert.match(source, /products\?select=\*&business_id=eq\.\$\{business\}&branch_id=eq\.\$\{branch\}&is_active=eq\.true&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /product_categories\?select=id,name,created_at&business_id=eq\.\$\{business\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /stock_movements\?select=\*&business_id=eq\.\$\{business\}&branch_id=eq\.\$\{branch\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /customers\?select=\*&business_id=eq\.\$\{encodeURIComponent\(session\.business_id\)\}&branch_id=eq\.\$\{encodeURIComponent\(branchId\)\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /vouchers\?select=\*&business_id=eq\.\$\{encodeURIComponent\(session\.business_id\)\}&branch_id=eq\.\$\{encodeURIComponent\(branchId\)\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /suppliers\?select=\*&business_id=eq\.\$\{encodeURIComponent\(session\.business_id\)\}&branch_id=eq\.\$\{encodeURIComponent\(branchId\)\}&order=created_at\.asc,id\.asc&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.match(source, /movementRows\.slice\(\)\.reverse\(\)/);
  assert.match(source, /categoriesByName = categoryRows\.slice\(\)\.sort/);
  assert.match(source, /localeCompare\(String\(b\.name \|\| \"\"\)\)/);
  assert.match(source, /localeCompare\(String\(b\.code \|\| \"\"\)\)/);
});
