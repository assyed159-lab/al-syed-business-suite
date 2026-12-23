import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");

test("staff management uses cloud invitations and branch membership APIs", () => {
  assert.match(source, /inviteBranchStaff/);
  assert.match(source, /getBranchMemberships/);
  assert.match(source, /saveBranchMembership/);
  assert.match(source, /type="email"/);
});

test("staff management no longer creates or manages browser-only PIN accounts", () => {
  assert.doesNotMatch(source, /localStorage/);
  assert.doesNotMatch(source, /USERS_KEY/);
  assert.doesNotMatch(source, /function addStaff/);
  assert.doesNotMatch(source, /function changeAdminPin/);
  assert.doesNotMatch(source, /type="password"/);
  assert.doesNotMatch(source, /function deleteUser/);
});

test("legacy browser accounts are not presented as usable cloud logins", () => {
  assert.match(source, /Successful cloud login par app in obsolete records ko browser se clear kar sakti hai/);
  assert.match(source, /cloud login mein use nahi hote/);
});

test("inventory permissions remain independently editable", () => {
  assert.match(source, /cloudPermissions\.inventory\?\.\[permission\]/);
  assert.match(source, /inventory: \{ \.*\.\.\.\(current\.inventory \|\| \{\}\)/);
});
