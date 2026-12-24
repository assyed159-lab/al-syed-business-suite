// Resolve only memberships that join a user's business membership to a group they belong to.
// This selects an active business context; it does not grant access or replace database RLS.
export function resolveAuthorizedMembership({
  userId,
  businessRows,
  groupRows,
  businesses,
  business,
  selectedBusinessId
} = {}) {
  if (!userId || !Array.isArray(businessRows) || !Array.isArray(groupRows)) {
    throw new Error("Is account ki valid Business aur Group membership nahi mili.");
  }

  const businessList = Array.isArray(businesses)
    ? businesses
    : (business ? [business] : []);
  const businessById = new Map();
  for (const row of businessList) {
    if (!row?.id || !row?.group_id) continue;
    businessById.set(String(row.id), row);
  }

  const groupById = new Map();
  for (const row of groupRows) {
    if (!row?.group_id) continue;
    const id = String(row.group_id);
    if (groupById.has(id)) {
      throw new Error("Duplicate Group membership record mila.");
    }
    groupById.set(id, row);
  }

  const seenBusinessIds = new Set();
  const validPairs = [];
  for (const membership of businessRows) {
    const businessId = String(membership?.business_id || "");
    if (!businessId || seenBusinessIds.has(businessId)) {
      if (businessId) throw new Error("Duplicate Business membership record mila.");
      continue;
    }
    seenBusinessIds.add(businessId);
    const businessRow = businessById.get(businessId);
    if (!businessRow) continue;
    const groupMembership = groupById.get(String(businessRow.group_id));
    if (!groupMembership) continue;
    validPairs.push({ membership, groupMembership, business: businessRow });
  }

  if (!validPairs.length) {
    throw new Error("Is account ki matching Business aur Group membership nahi mili.");
  }

  const selected = validPairs.find(item => item.business.id === selectedBusinessId)
    || validPairs[0];
  const { membership, groupMembership, business: businessRow } = selected;
  const isAdmin =
    ["owner", "admin"].includes(String(groupMembership.role || "").toLowerCase()) ||
    ["owner", "admin"].includes(String(membership.role || "").toLowerCase());

  return {
    id: userId,
    role: isAdmin ? "admin" : "staff",
    business_id: businessRow.id,
    business_name: businessRow.name || "",
    group_id: groupMembership.group_id,
    business_role: membership.role,
    group_role: groupMembership.role
  };
}

export function listAuthorizedBusinessMemberships({ userId, businessRows, groupRows, businesses } = {}) {
  if (!userId || !Array.isArray(businessRows) || !Array.isArray(groupRows) || !Array.isArray(businesses)) {
    throw new Error("Business membership list valid nahi.");
  }
  const businessById = new Map(businesses.filter(row => row?.id && row?.group_id).map(row => [String(row.id), row]));
  const groupById = new Map(groupRows.filter(row => row?.group_id).map(row => [String(row.group_id), row]));
  const seen = new Set();
  return businessRows.flatMap(membership => {
    const businessId = String(membership?.business_id || "");
    if (!businessId || seen.has(businessId)) return [];
    seen.add(businessId);
    const businessRow = businessById.get(businessId);
    const groupMembership = businessRow ? groupById.get(String(businessRow.group_id)) : null;
    if (!businessRow || !groupMembership) return [];
    const isAdmin =
      ["owner", "admin"].includes(String(groupMembership.role || "").toLowerCase()) ||
      ["owner", "admin"].includes(String(membership.role || "").toLowerCase());
    return [{
      business_id: businessRow.id,
      business_name: businessRow.name || "",
      group_id: groupMembership.group_id,
      business_role: membership.role,
      group_role: groupMembership.role,
      role: isAdmin ? "admin" : "staff"
    }];
  });
}
