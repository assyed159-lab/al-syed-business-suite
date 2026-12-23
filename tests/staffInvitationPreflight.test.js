import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../supabase/functions/invite-branch-staff/index.ts", import.meta.url),
  "utf8",
);

test("inactive branches are rejected before an Auth invitation is created", () => {
  assert.match(source, /\.select\("id,business_id,is_active"\)/);
  const branchGuard = source.indexOf("if (branch.is_active !== true)");
  const inviteCall = source.indexOf("auth.admin.inviteUserByEmail");
  assert.ok(branchGuard >= 0, "active branch guard must exist");
  assert.ok(inviteCall >= 0, "Auth invite call must exist");
  assert.ok(branchGuard < inviteCall, "branch validation must happen before Auth invitation");
});

test("businesses without an Al Syed Group link are rejected before an Auth invitation", () => {
  assert.match(source, /\.from\("businesses"\)/);
  assert.match(source, /\.select\("id,group_id"\)/);
  const groupGuard = source.indexOf("if (!business.group_id)");
  const inviteCall = source.indexOf("auth.admin.inviteUserByEmail");
  assert.ok(groupGuard >= 0, "group link guard must exist");
  assert.ok(inviteCall >= 0, "Auth invite call must exist");
  assert.ok(groupGuard < inviteCall, "group link validation must happen before Auth invitation");
});

test("the existing secure membership RPC remains the provisioning step", () => {
  assert.match(source, /rpc\(\s*"assign_branch_staff_membership"/);
  assert.match(source, /p_business_id: businessId/);
  assert.match(source, /p_branch_id: branchId/);
  assert.match(source, /p_user_id: invited\.user\.id/);
});
