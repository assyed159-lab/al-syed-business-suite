import test from "node:test";
import assert from "node:assert/strict";
import { resolveAuthorizedMembership, listAuthorizedBusinessMemberships } from "../src/membershipUtils.js";

const base = {
  userId: "user-1",
  businessRows: [{ business_id: "business-1", role: "member" }],
  groupRows: [{ group_id: "group-1", role: "member" }],
  businesses: [{ id: "business-1", name: "Shop One", group_id: "group-1" }]
};

test("resolves a matching single business and group membership", () => {
  assert.deepEqual(resolveAuthorizedMembership(base), {
    id: "user-1", role: "staff", business_id: "business-1",
    business_name: "Shop One", group_id: "group-1",
    business_role: "member", group_role: "member"
  });
});

test("owner or admin membership resolves to admin role", () => {
  const result = resolveAuthorizedMembership({
    ...base, groupRows: [{ group_id: "group-1", role: "owner" }]
  });
  assert.equal(result.role, "admin");
});

test("selects the requested shop when one owner has multiple businesses in one group", () => {
  const input = {
    ...base,
    businessRows: [
      { business_id: "business-1", role: "admin" },
      { business_id: "business-2", role: "admin" }
    ],
    businesses: [
      { id: "business-1", name: "Jewelry Shop", group_id: "group-1" },
      { id: "business-2", name: "Cosmetics Shop", group_id: "group-1" }
    ],
    selectedBusinessId: "business-2"
  };
  assert.equal(resolveAuthorizedMembership(input).business_id, "business-2");
  assert.equal(resolveAuthorizedMembership(input).business_name, "Cosmetics Shop");
});

test("supports memberships across separate groups without mixing tenants", () => {
  const input = {
    ...base,
    businessRows: [
      { business_id: "business-1", role: "admin" },
      { business_id: "business-2", role: "member" }
    ],
    groupRows: [
      { group_id: "group-1", role: "owner" },
      { group_id: "group-2", role: "member" }
    ],
    businesses: [
      { id: "business-1", name: "Shop One", group_id: "group-1" },
      { id: "business-2", name: "Shop Two", group_id: "group-2" }
    ],
    selectedBusinessId: "business-2"
  };
  const resolved = resolveAuthorizedMembership(input);
  assert.equal(resolved.business_id, "business-2");
  assert.equal(resolved.group_id, "group-2");
  assert.equal(resolved.role, "staff");
});

test("falls back to the first authorized business if saved selection is no longer accessible", () => {
  const input = {
    ...base,
    businessRows: [
      { business_id: "business-1", role: "admin" },
      { business_id: "business-2", role: "admin" }
    ],
    businesses: [
      { id: "business-1", name: "Shop One", group_id: "group-1" },
      { id: "business-2", name: "Shop Two", group_id: "group-1" }
    ],
    selectedBusinessId: "not-authorized"
  };
  assert.equal(resolveAuthorizedMembership(input).business_id, "business-1");
});

test("lists only business memberships that match a user's group memberships", () => {
  const options = listAuthorizedBusinessMemberships({
    ...base,
    businessRows: [
      { business_id: "business-1", role: "admin" },
      { business_id: "business-2", role: "admin" },
      { business_id: "not-in-group", role: "admin" }
    ],
    businesses: [
      { id: "business-1", name: "Shop One", group_id: "group-1" },
      { id: "business-2", name: "Shop Two", group_id: "group-2" },
      { id: "not-in-group", name: "Blocked Shop", group_id: "group-3" }
    ]
  });
  assert.deepEqual(options.map(option => option.business_id), ["business-1"]);
});

test("rejects missing membership data and duplicate memberships", () => {
  assert.throws(() => resolveAuthorizedMembership({ ...base, businessRows: [] }));
  assert.throws(() => resolveAuthorizedMembership({ ...base, groupRows: [] }));
  assert.throws(() => resolveAuthorizedMembership({
    ...base,
    businessRows: [...base.businessRows, ...base.businessRows]
  }));
  assert.throws(() => resolveAuthorizedMembership({
    ...base,
    groupRows: [...base.groupRows, ...base.groupRows]
  }));
  assert.throws(() => resolveAuthorizedMembership({ ...base, userId: "" }));
});

test("does not treat arbitrary roles as administrator", () => {
  const result = resolveAuthorizedMembership({
    ...base,
    businessRows: [{ business_id: "business-1", role: "superuser" }],
    groupRows: [{ group_id: "group-1", role: "manager" }]
  });
  assert.equal(result.role, "staff");
});

test("rejects businesses whose group is not in the user's group memberships", () => {
  assert.throws(() => resolveAuthorizedMembership({
    ...base,
    businesses: [{ id: "business-1", name: "Foreign Shop", group_id: "foreign-group" }]
  }));
});

test("rejects malformed business and group identifiers", () => {
  assert.throws(() => resolveAuthorizedMembership({
    ...base,
    businessRows: [{ business_id: "", role: "admin" }]
  }));
  assert.throws(() => resolveAuthorizedMembership({
    ...base,
    groupRows: [{ group_id: "", role: "owner" }]
  }));
});
