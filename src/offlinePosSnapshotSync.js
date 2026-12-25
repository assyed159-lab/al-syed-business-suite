import { saveOfflineBranchSnapshot } from "./offlinePosStorage.js";

/**
 * Cache only cloud-confirmed POS data. Identity is rechecked after the
 * asynchronous cloud reads so a business/account switch cannot cross-write
 * another user's snapshot.
 */
export async function cacheVerifiedOfflinePosSnapshot({
  expectedContext,
  currentContext,
  branchId,
  products,
  customers,
  cachedAt
}) {
  if (
    !expectedContext?.online ||
    !currentContext?.online ||
    !branchId ||
    expectedContext.businessId !== currentContext.businessId ||
    expectedContext.userId !== currentContext.userId ||
    !Array.isArray(products) ||
    !Array.isArray(customers)
  ) {
    return { saved: false, reason: "identity-changed-or-data-invalid" };
  }

  const safeCustomers = customers.map(customer => ({
    id: String(customer.id || customer.cloud_id || ""),
    cloud_id: String(customer.cloud_id || customer.id || ""),
    name: String(customer.name || ""),
    phone: String(customer.phone || ""),
    membership: String(customer.membership || "Basic")
  })).filter(customer => customer.id);

  const result = await saveOfflineBranchSnapshot({
    businessId: currentContext.businessId,
    branchId,
    userId: currentContext.userId,
    products,
    customers: safeCustomers,
    ...(cachedAt ? { cachedAt } : {})
  });

  return { saved: true, ...result };
}
