import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/20261223110000_consolidated_staff_module_permissions.sql", import.meta.url), "utf8");
const pricePermissionsMigration = readFileSync(new URL("../supabase/migrations/20261231120000_staff_price_discount_default_deny.sql", import.meta.url), "utf8");
const postgres = readFileSync(new URL("../supabase/tests/inventory_permissions_postgres.test.sql", import.meta.url), "utf8");
const fixture = readFileSync(new URL("../supabase/tests/inventory_permissions_postgres_fixture.sql", import.meta.url), "utf8");

test("financial write RPCs have independent server-side module guards", () => {
  for (const module of ["purchases", "expenses", "supplier_payments", "customer_payments"]) {
    assert.ok(migration.includes(module), `Missing ${module} guard`);
  }
  assert.match(migration, /Purchase create permission required/);
  assert.match(migration, /Expense create permission required/);
  assert.match(migration, /Supplier payment create permission required/);
  assert.match(migration, /Customer payment create permission required/);
  assert.match(migration, /v_paid > 0 and not public\.has_branch_module_access/);
});

test("Cash Register requests, approvals and rejections use separate branch grants", () => {
  assert.match(migration, /request_cash_in/);
  assert.match(migration, /request_cash_out/);
  assert.match(migration, /case when p_status=''approved'' then ''approve'' else ''reject'' end/);
  assert.match(migration, /Cash Register review permission required/);
  assert.ok(migration.includes("as restrictive"));
  assert.ok(migration.includes("as permissive"));
  assert.ok(migration.includes("Cash Register module view permits scoped reads"));
  assert.ok(migration.includes("or public.has_branch_module_access(business_id, branch_id, 'cash_register', 'view', null)"));
  assert.ok(migration.includes("for select"));
  assert.ok(migration.includes("has_branch_module_access(business_id, branch_id, 'cash_register', 'view', null)"));
  assert.match(migration, /c\.branch_id/);
});

test("combined provisioning migration accepts both live Sales permission schema versions", () => {
  assert.match(migration, /Expected one supported Sales validation block/);
  assert.match(migration, /e\.key not in \(''create'',''discount'',''create_return'',''confirm_refund_payout'',''create_exchange''\)/);
  assert.match(migration, /e\.key not in \(''create'',''discount''\)/);
  assert.match(migration, /Expected one legacy Sales persistence field/);
  assert.match(migration, /Sales permission persistence is partially upgraded/);
  assert.match(migration, /\{sales,create_return\}/);
  assert.match(migration, /\{sales,confirm_refund_payout\}/);
  assert.match(migration, /\{sales,create_exchange\}/);
});

test("one provisioning rewrite validates and stores all module permission objects", () => {
  for (const module of ["purchases", "expenses", "supplier_payments", "customer_payments", "cash_register", "reports"]) {
    assert.ok(migration.includes(module), `Missing ${module} in combined provisioning RPC`);
  }
  assert.match(migration, /Invalid Sales permission/);
  assert.match(migration, /Invalid financial module permission/);
  assert.match(migration, /Invalid Cash Register permission/);
  assert.match(migration, /Invalid Reports permission/);
  assert.match(migration, /to service_role/);
  assert.match(migration, /get_current_branch_permissions/);
});

test("PostgreSQL fixture and integration suite cover all three permission groups", () => {
  for (const fn of ["commit_purchase", "commit_expense", "commit_supplier_payment", "commit_customer_payment", "create_cash_register_request", "review_cash_register_request"]) {
    assert.ok(fixture.includes(`create function public.${fn}`), `Missing fixture ${fn}`);
  }
  for (const marker of ["Financial module", "Cash Register", "Reports view/export"]) {
    assert.ok(postgres.includes(marker), `Missing PostgreSQL coverage for ${marker}`);
  }
});

const invitation = readFileSync(new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url), "utf8");
const staffUi = readFileSync(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const cashUi = readFileSync(new URL("../src/CashRegister.jsx", import.meta.url), "utf8");
const reportsUi = readFileSync(new URL("../src/Reports.jsx", import.meta.url), "utf8");
const client = readFileSync(new URL("../src/supabase.js", import.meta.url), "utf8");

test("staff invitation accepts all supported module grants as literal booleans", () => {
  for (const module of ["purchases", "expenses", "supplier_payments", "customer_payments", "cash_register", "reports"]) {
    assert.ok(invitation.includes(module), `Invitation handler missing ${module}`);
  }
  assert.match(invitation, /financialModules/);
  assert.match(invitation, /cashRegisterActions/);
  assert.match(invitation, /reportsActions/);
});

test("failed staff provisioning revokes the newly invited Auth identity", () => {
  const assignmentFailure = invitation.indexOf("if (assignmentError || assignment?.success !== true)");
  const deleteUser = invitation.indexOf("adminClient.auth.admin.deleteUser(invited.user.id)", assignmentFailure);
  const failureResponse = invitation.indexOf("return json(500", assignmentFailure);
  assert.ok(assignmentFailure >= 0, "assignment failure branch must exist");
  assert.ok(deleteUser > assignmentFailure, "failed assignment must revoke the new invitation identity");
  assert.ok(failureResponse > deleteUser, "cleanup must be attempted before reporting failure");
  assert.match(invitation, /pending invitation could not be revoked/);
  assert.match(invitation, /pending invitation was revoked/);
  assert.doesNotMatch(invitation.slice(assignmentFailure, invitation.indexOf("return json(200", assignmentFailure)), /invitedUserId/);
});

test("Staff Management can edit existing branch assignments without re-inviting staff", () => {
  assert.match(staffUi, /editingAssignmentUserId/);
  assert.match(staffUi, /function editCloudAssignment\(item\)/);
  assert.match(staffUi, /saveBranchMembership\(/);
  assert.match(staffUi, /editingAssignmentIsActive/);
  assert.match(staffUi, /isActive: editingAssignmentIsActive/);
  assert.match(staffUi, /Update Staff Permissions/);
  assert.match(staffUi, /Edit Permissions/);
  assert.match(staffUi, /Cancel Edit/);
  assert.match(staffUi, /disabled=\{cloudLoading \|\| Boolean\(editingAssignmentUserId\)\}/);
  assert.match(client, /export async function saveBranchMembership/);
});

test("Staff Management exposes each module permission with default-deny values", () => {
  for (const label of ["Create Purchase", "Create Expense", "Record Supplier Payment", "Record Customer Payment", "View Cash Register", "Request Cash In", "Request Cash Out", "Approve Cash Request", "Reject Cash Request", "View Business Reports", "Export / Print Reports"]) {
    assert.ok(staffUi.includes(label), `Missing staff permission control: ${label}`);
  }
  assert.match(staffUi, /purchases: \{ create: false \}/);
  assert.match(staffUi, /cash_register: \{ view: false/);
  assert.match(staffUi, /reports: \{ view: false, export: false \}/);
});

test("Cash Register UI checks branch permissions and hides unauthorized actions", () => {
  assert.match(cashUi, /getCurrentBranchPermissions/);
  assert.match(cashUi, /canRequestCashIn/);
  assert.match(cashUi, /canRequestCashOut/);
  assert.match(cashUi, /canApprove/);
  assert.match(cashUi, /canReject/);
  assert.match(cashUi, /permissionsLoading/);
  assert.match(cashUi, /branchPermissionContextKey/);
  assert.match(cashUi, /branchPermissionsState\.contextKey === branchPermissionContextKey/);
  assert.match(cashUi, /setBranchPermissionsState\(\{ contextKey: branchPermissionContextKey, permissions: \{\} \}\)/);
});

test("Reports navigation, viewing and export controls are independently gated", () => {
  assert.match(app, /branchPermissionContextKey/);
  assert.match(app, /branchPermissionsState\.contextKey === branchPermissionContextKey/);
  assert.match(app, /branchPermissions\.reports\?\.view === true/);
  assert.match(app, /page === "Reports" && canViewReports/);
  assert.match(app, /<Reports key=\{branchPermissionContextKey\}/);
  assert.match(reportsUi, /canExport = false/);
  assert.match(reportsUi, /if \(!canExport\) return;/);
  assert.match(reportsUi, /\{canExport && <div/);
  assert.match(client, /get_current_branch_permissions/);
});

test("legacy staff permissions cannot imply Inventory price edits or Sales discounts", () => {
  assert.ok(pricePermissionsMigration.includes("p_module in ('inventory','sales','purchases','expenses','supplier_payments','customer_payments','cash_register','reports','customers')"));
  assert.ok(pricePermissionsMigration.includes("then jsonb_typeof(bm.permissions -> p_module) = 'object'"));
  assert.match(pricePermissionsMigration, /'inventory',\s*jsonb_build_object\(/);
  assert.match(pricePermissionsMigration, /'edit', false/);
  assert.match(pricePermissionsMigration, /'sales',\s*jsonb_build_object\(/);
  assert.match(pricePermissionsMigration, /'discount', false/);
  assert.match(postgres, /Legacy create permission leaked into a new staff module/);
  assert.match(postgres, /Legacy catalogue view and ordinary POS sale creation should remain available/);
  assert.match(postgres, /Unexpected legacy staff product price edit after permission backfill/);
  assert.match(postgres, /Unexpected legacy staff POS discount after permission backfill/);
});

const purchasesUi = readFileSync(new URL("../src/Purchases.jsx", import.meta.url), "utf8");
const expensesUi = readFileSync(new URL("../src/Expenses.jsx", import.meta.url), "utf8");
const suppliersUi = readFileSync(new URL("../src/Suppliers.jsx", import.meta.url), "utf8");
const customersUi = readFileSync(new URL("../src/Customers.jsx", import.meta.url), "utf8");

test("financial write forms and payment actions are gated by their own grants", () => {
  assert.match(app, /canCreateExpense = isAdmin \|\| branchPermissions\.expenses\?\.create === true/);
  assert.match(app, /canCreatePurchase = isAdmin \|\| branchPermissions\.purchases\?\.create === true/);
  assert.match(app, /canCreateSupplierPayment = isAdmin \|\| branchPermissions\.supplier_payments\?\.create === true/);
  assert.match(app, /canCreateCustomerPayment = isAdmin \|\| branchPermissions\.customer_payments\?\.create === true/);
  assert.match(purchasesUi, /if \(!canCreatePurchase\) return alert/);
  assert.match(purchasesUi, /if \(!canCreateSupplierPayment\) return alert/);
  assert.match(purchasesUi, /\{canCreatePurchase && <div className="purchase-card">/);
  assert.match(purchasesUi, /canCreateSupplierPayment \? <>/);
  assert.match(expensesUi, /if \(!canCreate\) return alert/);
  assert.match(expensesUi, /\{canCreate && <>/);
  assert.match(suppliersUi, /if \(!canCreatePayment\) return alert/);
  assert.match(suppliersUi, /\{canCreatePayment && <section className="supplier-card">/);
  assert.match(customersUi, /if \(!canCreatePayment\) return window\.alert/);
  assert.match(customersUi, /\{canCreatePayment && Number\(sale\.remaining \|\| 0\)/);
});

test("partial nested staff permission objects preserve safe legacy access without granting sensitive actions", () => {
  assert.match(pricePermissionsMigration, /jsonb_build_object\([\s\S]*?'inventory',[\s\S]*?'sales',[\s\S]*?\) \|\| case/);
  assert.match(pricePermissionsMigration, /bm\.permissions #>> '\{inventory,view\}'/);
  assert.match(pricePermissionsMigration, /bm\.permissions #>> '\{sales,create\}'/);
  assert.match(pricePermissionsMigration, /'edit', false/);
  assert.match(pricePermissionsMigration, /'discount', false/);
  assert.match(fixture, /"inventory":\{"adjust_stock":true\},"sales":\{"discount":false\}/);
  const postgres = readFileSync(new URL("../supabase/tests/staff_price_discount_partial_permissions.test.sql", import.meta.url), "utf8");
  assert.match(postgres, /Legacy catalogue view was lost/);
  assert.match(postgres, /Existing explicit inventory\.adjust_stock grant was not preserved/);
  assert.match(postgres, /Legacy POS create was lost/);
  assert.match(postgres, /Sales discount was granted/);
});
