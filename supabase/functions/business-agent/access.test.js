import test from "node:test";
import assert from "node:assert/strict";
import { selectBusinessMembershipForBranch } from "./access.js";

test("selects the membership belonging to the selected branch business", () => {
  const memberships = [
    { business_id: "business-a", role: "admin" },
    { business_id: "business-b", role: "staff" }
  ];
  assert.deepEqual(
    selectBusinessMembershipForBranch(memberships, "business-b"),
    { business_id: "business-b", role: "staff" }
  );
});

test("does not authorize a membership from another business", () => {
  assert.equal(
    selectBusinessMembershipForBranch([{ business_id: "business-a", role: "admin" }], "business-b"),
    null
  );
});

test("rejects unsupported roles", () => {
  assert.equal(
    selectBusinessMembershipForBranch([{ business_id: "business-a", role: "viewer" }], "business-a"),
    null
  );
});

test("rejects duplicate matching memberships rather than guessing", () => {
  assert.equal(
    selectBusinessMembershipForBranch([
      { business_id: "business-a", role: "admin" },
      { business_id: "business-a", role: "staff" }
    ], "business-a"),
    null
  );
});

test("rejects missing or malformed membership data", () => {
  assert.equal(selectBusinessMembershipForBranch(null, "business-a"), null);
  assert.equal(selectBusinessMembershipForBranch([], "business-a"), null);
  assert.equal(selectBusinessMembershipForBranch([{ business_id: "business-a", role: "admin" }], ""), null);
});
