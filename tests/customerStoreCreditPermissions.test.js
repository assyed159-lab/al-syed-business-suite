import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/202612260001_customer_store_credit_module_permissions.sql", import.meta.url), "utf8");
const staffUi = readFileSync(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");
const customersUi = readFileSync(new URL("../src/Customers.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const provisioningBase = readFileSync(new URL("../supabase/migrations/202612210042_staff_membership_provisioning.sql", import.meta.url), "utf8");
const consolidatedProvisioning = readFileSync(new URL("../supabase/migrations/20261223110000_consolidated_staff_module_permissions.sql", import.meta.url), "utf8");
const invitation = readFileSync(new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url), "utf8");

test("store credit RPCs require distinct customer module permissions", () => {
  assert.match(migration, /issue_store_credit/);
  assert.match(migration, /redeem_store_credit/);
  assert.match(migration, /Customer store credit issue permission required/);
  assert.match(migration, /Customer store credit redemption permission required/);
  assert.match(migration, /p_module in \(''purchases'',''expenses'',''supplier_payments'',''customer_payments'',''cash_register'',''reports'',''customers''\)/);
  assert.match(migration, /Expected one strict module allow-list/);
});

test("legacy branch create grants cannot implicitly authorize store credit", () => {
  assert.match(migration, /''customers'',''issue_store_credit'',null/);
  assert.match(migration, /''customers'',''redeem_store_credit'',null/);
  assert.match(migration, /p_permissions->''customers''/);
  assert.match(migration, /Invalid Customer Store Credit permission/);
});

test("staff provisioning and invitation accept only the two explicit store credit actions", () => {
  assert.match(migration, /e\.key not in \(''issue_store_credit'',''redeem_store_credit''\)/);
  assert.match(migration, /assign_branch_staff_membership\(uuid,uuid,uuid,text,jsonb\)/);
  assert.doesNotMatch(migration, /grant execute on function public\.assign_branch_staff_membership/);
  assert.match(invitation, /customerStoreCreditActions = \["view_financials", "issue_store_credit", "redeem_store_credit"\]/);
  assert.match(staffUi, /Issue Store Credit/);
  assert.match(staffUi, /Redeem Store Credit/);
  assert.match(staffUi, /customers: \{ view_financials: false, issue_store_credit: false, redeem_store_credit: false \}/);
});

test("customer credit actions are separately hidden and guarded in the UI", () => {
  assert.match(app, /branchPermissions\.customers\?\.issue_store_credit === true/);
  assert.match(app, /branchPermissions\.customers\?\.redeem_store_credit === true/);
  assert.match(customersUi, /if \(!canViewFinancials \|\| !canIssueStoreCredit\) return window\.alert/);
  assert.match(customersUi, /if \(!canViewFinancials \|\| !canRedeemStoreCredit\) return window\.alert/);
  assert.match(customersUi, /canIssueStoreCredit && <button/);
  assert.match(customersUi, /canRedeemStoreCredit && cloudSalesStatus/);
});


test("staff provisioning migration uses a formatting-independent membership insert anchor", () => {
  assert.ok(provisioningBase.includes(`insert into public.branch_memberships(
    business_id,branch_id,user_id,role,permissions,is_active,updated_at
  )`));
  assert.match(consolidatedProvisioning, /v_module_permissions jsonb; v_module text; v_cash_register jsonb; v_reports jsonb;/);
  assert.equal(migration.split("v_old := 'insert into public.branch_memberships';").length - 1, 1);
  assert.ok(!migration.includes("v_old := ' insert into public.branch_memberships(business_id"));
});
