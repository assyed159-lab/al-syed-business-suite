import test from "node:test";
import assert from "node:assert/strict";
import { resolveAuthorizedMembership } from "../src/membershipUtils.js";

const base = {
  userId: "user-1",
  businessRows: [{ business_id: "business-1", role: "member" }],
  groupRows: [{ group_id: "group-1", role: "member" }],
  business: { id: "business-1", name: "Shop One", group_id: "group-1" }
};

test("resolves a matching single business and group membership", () => {
  assert.deepEqual(resolveAuthorizedMembership(base), {
    id: "user-1",
    role: "staff",
    business_id: "business-1",
    business_name: "Shop One",
    group_id: "group-1",
    business_role: "member",
    group_role: "member"
  });
});

test("owner or admin membership resolves to admin role", () => {
  const result = resolveAuthorizedMembership({
    ...base,
    groupRows: [{ group_id: "group-1", role: "owner" }]
  });
  assert.equal(result.role, "admin");
});

test("rejects missing, duplicate, or malformed membership rows", () => {
  for (const input of [
    { ...base, businessRows: [] },
    { ...base, businessRows: [base.businessRows[0], base.businessRows[0]] },
    { ...base, groupRows: [] },
    { ...base, groupRows: [base.groupRows[0], base.groupRows[0]] },
    { ...base, businessRows: null },
    { ...base, userId: "" }
  ]) assert.throws(() => resolveAuthorizedMembership(input));
});

test("rejects missing business and group identifiers", () => {
  assert.throws(() => resolveAuthorizedMembership({
    ...base, businessRows: [{ role: "member" }]
  }));
  assert.throws(() => resolveAuthorizedMembership({
    ...base, groupRows: [{ role: "member" }]
  }));
});

test("rejects business id or group id mismatch", () => {
  assert.throws(() => resolveAuthorizedMembership({
    ...base, business: { ...base.business, id: "other-business" }
  }));
  assert.throws(() => resolveAuthorizedMembership({
    ...base, business: { ...base.business, group_id: "other-group" }
  }));
});

test("does not treat arbitrary roles as administrator", () => {
  const result = resolveAuthorizedMembership({
    ...base,
    businessRows: [{ business_id: "business-1", role: "superuser" }],
    groupRows: [{ group_id: "group-1", role: "manager" }]
  });
  assert.equal(result.role, "staff");
});
