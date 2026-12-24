import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/20261223100000_reports_staff_permissions.sql", import.meta.url), "utf8");
const invitation = readFileSync(new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url), "utf8");
const userManagement = readFileSync(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const reports = readFileSync(new URL("../src/Reports.jsx", import.meta.url), "utf8");
const postgresTest = readFileSync(new URL("../supabase/tests/inventory_permissions_postgres.test.sql", import.meta.url), "utf8");

test("trusted staff provisioning accepts only Reports view/export boolean grants", () => {
  assert.match(migration, /e\.key not in \(''view'',''export''\) or jsonb_typeof\(e\.value\)<>''boolean''/);
  assert.match(migration, /''view'',coalesce\(\(p_permissions#>>''\{reports,view\}''\)::boolean,false\)/);
  assert.match(migration, /''export'',coalesce\(\(p_permissions#>>''\{reports,export\}''\)::boolean,false\)/);
  assert.match(invitation, /const reportsActions = \["view", "export"\]/);
  assert.match(invitation, /reportsActions\.map\(\(key\) => \[key, reportsInput\[key\] === true\]\)/);
});

test("Staff Management exposes independent Reports view and export controls", () => {
  assert.ok(userManagement.includes('reports: {\n    view: false,\n    export: false'));
  assert.ok(userManagement.includes("View Business Reports"));
  assert.ok(userManagement.includes("Export / Print Reports"));
});

test("staff navigation and direct page rendering both require reports.view", () => {
  assert.match(app, /branchPermissions\.reports\?\.view === true/);
  assert.match(app, /name === "Reports" && canViewReports/);
  assert.match(app, /page === "Reports" && canViewReports/);
  assert.match(app, /getCurrentBranchPermissions\(selectedBranchId\)/);
});

test("all report download and print controls require reports.export", () => {
  assert.match(reports, /canExport = false/);
  assert.match(reports, /if \(!canExport\) return;/);
  assert.match(reports, /\{canExport && <div/);
});

test("PostgreSQL fixture verifies Reports view and export are persisted independently", () => {
  assert.match(postgresTest, /"reports":\{"view":true,"export":false\}/);
  assert.match(postgresTest, /Reports view\/export grants were not independently persisted/);
});
