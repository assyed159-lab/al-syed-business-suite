const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createOfflineSaleEnvelope(input, options = {}) {
  const id = options.id || globalThis.crypto?.randomUUID?.();
  if (!UUID_PATTERN.test(String(id || ""))) {
    throw new Error("Offline sale ke liye secure unique ID generate nahi hui.");
  }

  const businessId = String(input?.businessId || "").trim();
  const branchId = String(input?.branchId || "").trim();
  const userId = String(input?.userId || "").trim();
  if (!businessId || !branchId || !userId) {
    throw new Error("Offline sale mein business, branch aur user identity zaroori hai.");
  }
  if (!Array.isArray(input?.items) || input.items.length === 0) {
    throw new Error("Offline sale mein kam az kam aik product zaroori hai.");
  }

  const items = input.items.map((item) => {
    const productId = String(item?.productId || "").trim();
    const quantity = Number(item?.quantity);
    const unitPrice = Number(item?.unitPrice);
    if (!productId || !Number.isSafeInteger(quantity) || quantity <= 0 ||
        !Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error("Offline sale ka product, quantity ya price durust nahi.");
    }
    return { productId, quantity, unitPrice };
  });

  const subtotal = Number(input.subtotal);
  const discount = Number(input.discount || 0);
  const received = Number(input.received);
  const total = Number(input.total);
  if (![subtotal, discount, received, total].every(Number.isFinite) ||
      subtotal < 0 || discount < 0 || total < 0 || received < 0 ||
      discount > subtotal || total > subtotal - discount) {
    throw new Error("Offline sale ki payment amounts durust nahi.");
  }

  const paymentMethod = String(input.paymentMethod || "cash").toLowerCase();
  if (!["cash", "card", "jazzcash", "easypaisa", "other"].includes(paymentMethod)) {
    throw new Error("Offline sale ka payment method supported nahi.");
  }

  const createdAt = options.createdAt || new Date().toISOString();
  if (!Number.isFinite(Date.parse(createdAt))) {
    throw new Error("Offline sale ka creation time durust nahi.");
  }

  return {
    id,
    schemaVersion: 1,
    businessId,
    branchId,
    userId,
    createdAt,
    status: "pending",
    attempts: 0,
    lastError: "",
    syncedAt: null,
    serverSaleId: null,
    invoiceNumber: null,
    sale: {
      customerId: input.customerId ? String(input.customerId) : null,
      customerName: String(input.customerName || "").trim() || null,
      customerPhone: String(input.customerPhone || "").trim() || null,
      items,
      subtotal,
      discount,
      total,
      received,
      paymentMethod
    }
  };
}

export function isRetryableOfflineSyncError(error) {
  const status = Number(error?.status || error?.statusCode || 0);
  if (status === 0 || status === 408 || status === 425 || status === 429 || status >= 500) return true;
  const message = String(error?.message || error || "").toLowerCase();
  return /network|fetch|connection|timeout|temporar/.test(message);
}
