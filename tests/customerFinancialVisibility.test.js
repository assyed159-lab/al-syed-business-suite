import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/20261228120000_customer_financial_visibility.sql", import.meta.url), "utf8");
const storeCreditMigration = readFileSync(new URL("../supabase/migrations/202612260001_customer_store_credit_module_permissions.sql", import.meta.url), "utf8");
const customers = readFileSync(new URL("../src/Customers.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const staff = readFileSync(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");
const invitation = readFileSync(new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url), "utf8");
const supabaseClient = readFileSync(new URL("../src/supabase.js", import.meta.url), "utf8");
const pos = readFileSync(new URL("../src/Sales.jsx", import.meta.url), "utf8");
const classicPos = readFileSync(new URL("../src/SalesClassic.jsx", import.meta.url), "utf8");
const postgres = readFileSync(new URL("../supabase/tests/customer_store_credit_permissions.test.sql", import.meta.url), "utf8");

test("customer store-credit balances and ledger reads require customers.view_financials", () => {
  assert.match(migration, /customer_store_credits_financial_view/);
  assert.match(migration, /customer_store_credit_transactions_financial_view/);
  assert.equal((migration.match(/'customers', 'view_financials', null/g) || []).length, 2);
  assert.match(migration, /public\.is_business_admin\(business_id\)/);
  assert.match(postgres, /Customer financial records leaked without customers\.view_financials/);
  assert.match(postgres, /Customer loyalty points were directly selectable/);
  assert.match(postgres, /Authenticated role still has direct idempotency_key SELECT/);
  assert.match(postgres, /Explicit customers\.view_financials grant did not expose branch financial records/);
});

test("trusted staff provisioning validates and persists view_financials separately from issue and redeem", () => {
  assert.match(storeCreditMigration, /e\.key not in \(''issue_store_credit'',''redeem_store_credit''\)/);
  assert.match(migration, /e\.key not in \(''view_financials'',''issue_store_credit'',''redeem_store_credit''\)/);
  assert.match(migration, /\{customers,view_financials\}/);
  assert.match(invitation, /customerStoreCreditActions = \["view_financials", "issue_store_credit", "redeem_store_credit"\]/);
  assert.match(staff, /customers: \{ view_financials: false, issue_store_credit: false, redeem_store_credit: false \}/);
  assert.match(staff, /View Customer Financials/);
});

test("Customer Management avoids loading or exporting financial data without the view grant", () => {
  assert.match(app, /canViewCustomerFinancials = isAdmin \|\| branchPermissions\.customers\?\.view_financials === true/);
  assert.match(app, /canViewFinancials=\{canViewCustomerFinancials\}/);
  assert.match(customers, /if \(!canViewFinancials\) \{/);
  assert.match(customers, /canViewFinancials \? getCloudBranchStoreCredits\(branchId\) : Promise\.resolve\(\[\]\)/);
  assert.match(customers, /getCloudBranchCustomers\(branchId\)/);
  assert.match(supabaseClient, /getCloudBranchCustomers\(branchId\)/);
  assert.match(pos, /getCloudBranchCustomers\(branchId\)/);
  assert.match(classicPos, /getCloudBranchCustomers\(branchId\)/);
  assert.match(supabaseClient, /id,business_id,branch_id,name,phone,address,membership,notes,created_at/);
  assert.match(migration, /revoke select on table public\.customers from authenticated/);
  assert.match(migration, /grant select \([\s\S]*name, phone, address, membership, notes, created_at[\s\S]*\) on table public\.customers to authenticated/);
  assert.match(migration, /revoke select \(loyalty_points, idempotency_key\) on table public\.customers from authenticated/);
  assert.match(supabaseClient, /table: "customers"[\s\S]*select: "id,business_id,branch_id,name,phone,address,membership,notes,created_at"/);
  assert.match(supabaseClient, /select=\$\{customerColumns\}/);
  assert.match(customers, /if \(!canViewFinancials\) return \[\]/);
  assert.match(customers, /return customerSales\(customer\)\.reduce/);
  assert.doesNotMatch(customers, /customer\.loyalty_points/);
  assert.match(customers, /const rows = canViewFinancials\s*\?/);
  assert.match(customers, /Customer financial details are restricted/);
  assert.match(customers, /canViewFinancials && <>/);
  assert.match(customers, /if \(!canIssueStoreCredit\) return window\.alert/);
  assert.match(customers, /if \(canViewFinancials\) await refreshCloudCreditsAndSales\(\)/);
  assert.match(customers, /Balances and credit history remain hidden without View Customer Financials access/);
});

test("PostgreSQL tests verify default denial and explicit grant on both customer financial tables", () => {
  assert.match(postgres, /customer_store_credits/);
  assert.match(postgres, /customer_store_credit_transactions/);
  assert.match(postgres, /financial_visibility_default_deny/);
  assert.match(postgres, /financial_visibility_granted/);
  assert.match(postgres, /view_financials/);
});
