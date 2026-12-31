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
