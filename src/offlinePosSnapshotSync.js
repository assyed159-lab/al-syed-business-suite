import { getFreshOfflineBranchSnapshot, saveOfflineBranchSnapshot } from "./offlinePosStorage.js";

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
  posTaxSettings,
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
    ...(posTaxSettings ? { posTaxSettings } : {}),
    ...(cachedAt ? { cachedAt } : {})
  });

  return { saved: true, ...result };
}

/**
 * Read a recent snapshot only after a cloud load failed while the browser is
 * offline. The caller's identity is checked again after IndexedDB resolves.
 * This is a read-only catalog fallback; it does not authorize offline checkout.
 */
export async function loadVerifiedOfflinePosSnapshot({
  expectedContext,
  currentContext,
  branchId,
  networkOnline,
  now,
  maxAgeMs
}) {
  if (
    networkOnline !== false ||
    !branchId ||
    !expectedContext?.businessId ||
    !expectedContext?.userId ||
    expectedContext.businessId !== currentContext?.businessId ||
    expectedContext.userId !== currentContext?.userId
  ) {
    return null;
  }

  const options = {
    businessId: currentContext.businessId,
    branchId,
    userId: currentContext.userId
  };
  if (Number.isFinite(now)) options.now = now;
  if (Number.isFinite(maxAgeMs)) options.maxAgeMs = maxAgeMs;

  const snapshot = await getFreshOfflineBranchSnapshot(options);
  if (
    !snapshot ||
    snapshot.businessId !== currentContext.businessId ||
    snapshot.branchId !== branchId ||
    snapshot.userId !== currentContext.userId
  ) {
    return null;
  }

  return snapshot;
}
