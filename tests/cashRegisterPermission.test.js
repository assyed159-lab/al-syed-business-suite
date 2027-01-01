import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async path => readFile(new URL(path, import.meta.url), "utf8");

test("Cash Register defaults every staff action to denied", async () => {
  const staff = await source("../src/UserManagement.jsx");
  const initial = staff.slice(staff.indexOf("const initialPermissions"), staff.indexOf("export default function UserManagement"));
  assert.match(initial, /cash_register:\s*\{\s*view: false,\s*request_cash_in: false,\s*request_cash_out: false,\s*approve: false,\s*reject: false\s*\}/);
});

test("Cash Register exposes independent view, request, approve and reject grants", async () => {
  const staff = await source("../src/UserManagement.jsx");
  for (const label of [
    "View Cash Register",
    "Request Cash In",
    "Request Cash Out",
    "Approve Cash Request",
    "Reject Cash Request"
  ]) assert.ok(staff.includes(label), `Missing permission control: ${label}`);
  assert.match(staff, /cash_register:\s*\{\s*\.\.\.\(current\.cash_register \|\| \{\}\),\s*\[permission\]: event\.target\.checked\s*\}/);
});

test("Cash Register does not load transaction rows for staff without view permission", async () => {
  const cash = await source("../src/CashRegister.jsx");
  assert.match(cash, /const canView = isAdmin \|\| branchPermissions\.cash_register\?\.view === true/);
  assert.match(cash, /if \(isAdmin \|\| canView\) load\(\);/);
  assert.match(cash, /else if \(!permissionsLoading\)\s*\{\s*setRows\(\[\]\);/);
});

test("cash requests and approvals are guarded in the UI before calling server RPCs", async () => {
  const cash = await source("../src/CashRegister.jsx");
  assert.match(cash, /if \(\(type === "cash_in" && !canRequestCashIn\) \|\| \(type === "cash_out" && !canRequestCashOut\)\)/);
  assert.match(cash, /if \(\(status === "approved" && !canApprove\) \|\| \(status === "rejected" && !canReject\)\)/);
  assert.match(cash, /if \(!canView \|\| visibleRows\.length === 0\) return;/);
});

test("opening balance and daily closing remain business-admin-only UI features", async () => {
  const cash = await source("../src/CashRegister.jsx");
  assert.match(cash, /isAdmin && branchId \? getCashLedgerSummary/);
  assert.match(cash, /isAdmin && branchId \? getCashRegisterClosings/);
  assert.match(cash, /\{isAdmin && \(/);
});

test("Cash Register request and review RPCs enforce separate module grants on the server", async () => {
  const migration = await source("../supabase/migrations/20261223110000_consolidated_staff_module_permissions.sql");
  assert.match(migration, /case when p_transaction_type=''cash_in'' then ''request_cash_in'' else ''request_cash_out'' end/);
  assert.match(migration, /case when p_status=''approved'' then ''approve'' else ''reject'' end/);
  assert.match(migration, /Cash Register review permission required/);
  assert.match(migration, /Cash Register request permission required/);
});

test("opening balance and daily closing handlers fail closed for non-admin callers", async () => {
  const cash = await source("../src/CashRegister.jsx");
  assert.match(cash, /async function submitOpeningBalance\(event\)\s*\{\s*event\.preventDefault\(\);\s*if \(!isAdmin\)/);
  assert.match(cash, /async function submitDailyClosing\(event\)\s*\{\s*event\.preventDefault\(\);\s*if \(!isAdmin\)/);
});

test("Cash Register clears stale ledger balances before every refresh", async () => {
  const cash = await source("../src/CashRegister.jsx");
  assert.match(cash, /setLoading\(true\);\s*setError\(""\);\s*\/\/ A refresh invalidates the previous snapshot immediately[\s\S]*?setLedgerSummary\(null\);\s*setClosingHistory\(\[\]\);\s*try \{/);
  assert.match(cash, /disabled=\{busy \|\| user\?\.offline \|\| !branchId \|\| !ledgerSummary\}/);
});

test("Cash Register invalidates outstanding reads when the workspace unmounts", async () => {
  const cash = await source("../src/CashRegister.jsx");
  assert.match(cash, /useEffect\(\(\) => \(\) => \{\s*loadSequence\.current \+= 1;\s*\}, \[\]\);/);
});

test("opening balance and daily closing are server-enforced Admin-only actions", async () => {
  const opening = await source("../supabase/migrations/202612210010_cash_opening_balance.sql");
  const closing = await source("../supabase/migrations/202612210011_cash_register_daily_closing.sql");
  assert.match(opening, /if not public[.]is_business_admin[(]p_business_id[)] then\s+raise exception 'Only a business admin can record opening balances'/);
  assert.match(closing, /if not public[.]is_business_admin[(]p_business_id[)] then\s+raise exception 'Only a business admin can close the register'/);
  assert.match(opening, /revoke all on function public\.create_cash_opening_balance[\s\S]*?from public,anon/);
  assert.match(closing, /revoke all on function public\.close_cash_register_day[\s\S]*?from public,anon/);
});

test("Cash Register workspace remounts on user or branch change to prevent stale branch rows", async () => {
  const app = await source("../src/App.jsx");
  assert.ok(app.includes("<CashRegister key={branchPermissionContextKey}"));
});

test("branch-scoped workspaces remount when the signed-in user or selected branch changes", async () => {
  const app = await source("../src/App.jsx");
  for (const workspace of [
    "StockTransfers", "Inventory", "Sales", "Expenses", "Purchases",
    "Invoices", "Returns", "Customers", "Vouchers", "Suppliers",
    "CashRegister", "Accounts", "Reports"
  ]) {
    assert.ok(
      app.includes(`<${workspace} key={branchPermissionContextKey}`),
      `${workspace} must clear its local state when the user or branch context changes`
    );
  }
});

test("Cash Register CSV export reuses the shared formula-injection-safe cell sanitizer", async () => {
  const cash = await source("../src/CashRegister.jsx");
  assert.ok(cash.includes('import { csvCell } from "./csvExportUtils.js";'));
  assert.match(cash, /columns\.map\(\(\[label\]\) => csvCell\(label\)\)/);
  assert.match(cash, /columns\.map\(\(\[, getValue\]\) => csvCell\(getValue\(row\)\)\)/);
  assert.ok(!cash.includes("const escapeCsv = value =>"), "Cash Register must not reintroduce a weaker local CSV sanitizer");
});


test("Cash Register input limits match the server RPC constraints", async () => {
  const cash = await source("../src/CashRegister.jsx");
  for (const markup of [
    '<input type="number" min="0.01" max="999999999999" step="0.01" required value={openingAmount}',
    '<input maxLength={160} value={openingReference}',
    '<input maxLength={1000} value={closingNote}',
    '<input type="number" min="0.01" max="999999999999" step="0.01" required value={amount}',
    '<input required maxLength={200} value={reason}',
    '<input maxLength={1000} value={notes}',
    '<input maxLength={1000} value={reviewNotes[row.id] || ""}'
  ]) {
    assert.ok(cash.includes(markup), `Missing Cash Register input guardrail: ${markup}`);
  }
});;;
