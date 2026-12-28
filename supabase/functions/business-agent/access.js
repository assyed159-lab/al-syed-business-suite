export function selectBusinessMembershipForBranch(memberships, branchBusinessId) {
  if (!Array.isArray(memberships) || !branchBusinessId) return null;
  const matches = memberships.filter((membership) =>
    String(membership?.business_id || "") === String(branchBusinessId) &&
    ["admin", "staff"].includes(membership?.role)
  );
  return matches.length === 1 ? matches[0] : null;
}
