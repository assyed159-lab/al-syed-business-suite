// Pure validation for the membership contract used to establish a signed-in app session.
// This does not grant access; it only rejects incomplete or mismatched membership data.
export function resolveAuthorizedMembership({ userId, businessRows, groupRows, business } = {}) {
  if (
    !userId ||
    !Array.isArray(businessRows) ||
    businessRows.length !== 1 ||
    !Array.isArray(groupRows) ||
    groupRows.length !== 1
  ) {
    throw new Error("Is account ki valid Business aur Group membership nahi mili.");
  }

  const membership = businessRows[0];
  const groupMembership = groupRows[0];

  if (!membership?.business_id || !groupMembership?.group_id) {
    throw new Error("Business aur Group mapping mukammal nahi.");
  }

  if (!business) {
    return {
      businessId: membership.business_id,
      groupId: groupMembership.group_id
    };
  }

  if (
    !business.id ||
    business.id !== membership.business_id ||
    business.group_id !== groupMembership.group_id
  ) {
    throw new Error("Business aur Group mapping match nahi karti.");
  }

  const isAdmin =
    ["owner", "admin"].includes(String(groupMembership.role || "").toLowerCase()) ||
    ["owner", "admin"].includes(String(membership.role || "").toLowerCase());

  return {
    id: userId,
    role: isAdmin ? "admin" : "staff",
    business_id: business.id,
    business_name: business.name,
    group_id: groupMembership.group_id,
    business_role: membership.role,
    group_role: groupMembership.role
  };
}
