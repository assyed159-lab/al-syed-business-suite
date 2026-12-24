import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/20261223090000_cash_register_module_permissions.sql", import.meta.url), "utf8");
const invitation = readFileSync(new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url), "utf8");
const ui = readFileSync(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");
const cashUi = readFileSync(new URL("../src/CashRegister.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const client = readFileSync(new URL("../src/supabase.js", import.meta.url), "utf8");

test("cash-in and cash-out requests require their own module grants", () => {
  assert.match(migration, /''cash_register'',case when p_transaction_type=''cash_in'' then ''request_cash_in'' else ''request_cash_out'' end/);
  assert.match(migration, /Cash Register request permission required/);
});

test("approval and rejection are distinct and checked against the request branch", () => {
  assert.match(migration, /public\.cash_register_transactions c where c\.id=p_request_id/);
  assert.match(migration, /case when p_status=''approved'' then ''approve'' else ''reject'' end/);
  assert.match(migration, /Cash Register review permission required/);
  assert.match(migration, /public\.get_current_branch_permissions/);
});

test("staff provisioning validates and persists only supported literal boolean cash grants", () => {
  assert.ok(migration.includes("e.key not in (''view'',''request_cash_in'',''request_cash_out'',''approve'',''reject'') or jsonb_typeof(e.value)<>''boolean''"));
  assert.match(migration, /''view'',coalesce\(\(p_permissions#>>''\{cash_register,view\}''\)::boolean,false\)/);
  assert.match(invitation, /const cashRegisterActions = \["view", "request_cash_in", "request_cash_out", "approve", "reject"\]/);
  assert.match(invitation, /cashRegisterActions\.map\(\(key\) => \[key, cashInput\[key\] === true\]\)/);
});

test("Staff Management exposes separate Cash Register controls", () => {
  for (const label of ["View Cash Register", "Request Cash In", "Request Cash Out", "Approve Cash Request", "Reject Cash Request"]) {
    assert.ok(ui.includes(label), `Missing ${label} control`);
  }
});

test("staff Cash Register UI loads branch grants and limits sensitive admin-only features", () => {
  assert.match(cashUi, /getCurrentBranchPermissions/);
  assert.match(cashUi, /canApprove = isAdmin \|\| branchPermissions\.cash_register\?\.approve === true/);
  assert.match(cashUi, /canReject = isAdmin \|\| branchPermissions\.cash_register\?\.reject === true/);
  assert.match(cashUi, /\{isAdmin && <section/);
  assert.match(app, /"Cash Register"/);
  assert.match(client, /rpc\/get_current_branch_permissions/);
});
