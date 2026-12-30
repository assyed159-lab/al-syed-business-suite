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
  posTaxSettings = null,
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

  let safeTaxSettings = null;
  if (posTaxSettings !== null && posTaxSettings !== undefined) {
    const rate = Number(posTaxSettings.rate);
    const label = String(posTaxSettings.label || "Tax").trim();
    if (typeof posTaxSettings.enabled !== "boolean" ||
        !Number.isFinite(rate) || rate < 0 || rate > 100 ||
        !label || label.length > 40 ||
        !["inclusive", "exclusive"].includes(posTaxSettings.mode)) {
      return { saved: false, reason: "tax-settings-invalid" };
    }
    safeTaxSettings = {
      enabled: posTaxSettings.enabled,
      rate,
      label,
      mode: posTaxSettings.mode
    };
  }

  // POS only needs a small, explicit catalogue contract. The cloud product
  // loader returns select=* for online inventory screens; never persist its
  // purchase cost, supplier, margin, or unrelated product metadata offline.
  const safeProducts = products.map(product => {
    const saleValue = product.sale ?? product.sale_price;
    const quantityValue = product.quantity;
    return {
      id: String(product.id || product.cloud_id || "").trim(),
      cloud_id: String(product.cloud_id || product.id || "").trim(),
      name: String(product.name || "").trim(),
      sale: Number(saleValue),
      quantity: Number(quantityValue),
      code: String(product.code || ""),
      barcode: String(product.barcode || ""),
      sku: String(product.sku || ""),
      category: String(product.category || ""),
      hasSale: saleValue !== null && saleValue !== undefined && String(saleValue).trim() !== "",
      hasQuantity: quantityValue !== null && quantityValue !== undefined && String(quantityValue).trim() !== ""
    };
  }).filter(product =>
    product.id &&
    product.name &&
    product.hasSale &&
    product.hasQuantity &&
    Number.isFinite(product.sale) && product.sale >= 0 &&
    Number.isFinite(product.quantity) && product.quantity >= 0
  ).map(({ hasSale, hasQuantity, ...product }) => product);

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
    products: safeProducts,
    customers: safeCustomers,
    posTaxSettings: safeTaxSettings,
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
