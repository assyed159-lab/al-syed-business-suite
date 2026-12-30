import { calculatePosTaxTotals, calculateSplitTender } from "./posTaxSplitTenderUtils.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const toMinorUnits = value => Math.round((value + Number.EPSILON) * 100);

// Offline checkout is deliberately opt-in. Only the literal string "true"
// enables it; undefined, empty, false, or malformed build values fail closed.
export function isOfflinePosCheckoutEnabled(value) {
  return String(value ?? "").trim().toLowerCase() === "true";
}



/** Calculate the offline quote from the last cloud-verified tax settings. */
export function calculateOfflinePosQuote({ subtotal, discount = 0, taxSettings }) {
  const safeSubtotal = Number(subtotal);
  const safeDiscount = Number(discount);
  const rate = Number(taxSettings?.rate);
  const label = String(taxSettings?.label || "").trim();
  const mode = taxSettings?.mode;
  if (!taxSettings || typeof taxSettings.enabled !== "boolean" ||
      !Number.isFinite(safeSubtotal) || safeSubtotal < 0 ||
      !Number.isFinite(safeDiscount) || safeDiscount < 0 || safeDiscount > safeSubtotal ||
      !Number.isFinite(rate) || rate < 0 || rate > 100 ||
      !label || label.length > 40 ||
      !["inclusive", "exclusive"].includes(mode)) {
    throw new Error("Cached POS tax settings or offline sale amounts are invalid.");
  }
  return calculatePosTaxTotals({
    subtotal: safeSubtotal,
    discount: safeDiscount,
    enabled: taxSettings.enabled,
    rate,
    label,
    mode
  });
}

export const DEFAULT_OFFLINE_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function isOfflineSnapshotFresh(snapshot, { maxAgeMs = DEFAULT_OFFLINE_SNAPSHOT_MAX_AGE_MS, now = Date.now() } = {}) {
  if (!snapshot || !Number.isFinite(maxAgeMs) || maxAgeMs < 0 || !Number.isFinite(now)) return false;
  const cachedAt = Date.parse(snapshot.cachedAt);
  if (!Number.isFinite(cachedAt) || cachedAt > now) return false;
  return now - cachedAt <= maxAgeMs;
}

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
  if (String(input?.voucherCode || input?.voucher_code || "").trim()) {
    throw new Error("Offline voucher redemption supported nahi; internet reconnect karke voucher apply karein.");
  }

  const items = input.items.map(item => {
    const productId = String(item?.productId || "").trim();
    const quantity = Number(item?.quantity);
    const unitPrice = Number(item?.unitPrice);
    // Fractional quantities are valid for jewelry sold by weight/measurement.
    if (!productId || !Number.isFinite(quantity) || quantity <= 0 ||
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
      discount > subtotal) {
    throw new Error("Offline sale ki payment amounts durust nahi.");
  }

  const calculatedSubtotal = toMinorUnits(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
  if (calculatedSubtotal !== toMinorUnits(subtotal)) {
    throw new Error("Offline sale ka subtotal product quantities aur prices se match nahi karta.");
  }
  const paymentMethodInput = String(input.paymentMethod || "cash").trim().toLowerCase();
  const defaultPaymentMethod = paymentMethodInput === "bank transfer" ? "bank" : paymentMethodInput;
  if (!["cash", "card", "jazzcash", "easypaisa", "bank", "other"].includes(defaultPaymentMethod)) {
    throw new Error("Offline sale ka payment method supported nahi.");
  }

  // The active POS caller captures settings as expectedTaxSettings; accept
  // that canonical shape first, while retaining the direct-field shape for
  // isolated legacy callers and unit tests.
  const capturedTaxSettings = input.expectedTaxSettings && typeof input.expectedTaxSettings === "object"
    ? input.expectedTaxSettings
    : input;
  const taxEnabled = capturedTaxSettings.enabled === true || capturedTaxSettings.taxEnabled === true;
  const taxRate = Number(capturedTaxSettings.rate ?? capturedTaxSettings.taxRate ?? 0);
  const taxLabel = String(capturedTaxSettings.label || capturedTaxSettings.taxLabel || "Tax").trim() || "Tax";
  const taxMode = capturedTaxSettings.mode ?? capturedTaxSettings.taxMode ?? "exclusive";
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100 ||
      taxLabel.length > 40 || !["inclusive", "exclusive"].includes(taxMode)) {
    throw new Error("Offline sale ki tax settings durust nahi.");
  }
  const taxTotals = calculatePosTaxTotals({
    subtotal, discount, enabled: taxEnabled, rate: taxRate, label: taxLabel, mode: taxMode
  });
  if (toMinorUnits(total) !== toMinorUnits(taxTotals.total) ||
      (input.taxableBase != null && toMinorUnits(input.taxableBase) !== toMinorUnits(taxTotals.taxableBase)) ||
      (input.taxAmount != null && toMinorUnits(input.taxAmount) !== toMinorUnits(taxTotals.taxAmount))) {
    throw new Error("Offline sale ka tax quote subtotal aur configured tax settings se match nahi karta.");
  }

  const rawAllocations = Array.isArray(input.paymentAllocations)
    ? input.paymentAllocations
    : received > 0
      ? [{ method: defaultPaymentMethod, amount: Math.min(received, taxTotals.total) }]
      : [];
  const cashApplied = rawAllocations.reduce((sum, entry) =>
    sum + (String(entry?.method || "").trim().toLowerCase() === "cash" ? Number(entry?.amount || 0) : 0), 0);
  const cashReceived = input.cashReceived === undefined
    ? (cashApplied > 0 ? (Array.isArray(input.paymentAllocations) ? cashApplied : Math.max(cashApplied, received)) : 0)
    : Number(input.cashReceived);
  const tenderTotals = calculateSplitTender({
    total: taxTotals.total,
    allocations: rawAllocations,
    cashReceived
  });
  if (Array.isArray(input.paymentAllocations) && toMinorUnits(received) !== toMinorUnits(tenderTotals.applied)) {
    throw new Error("Offline received amount must equal the split payment allocations.");
  }
  const paymentMethod = tenderTotals.allocations.length === 1
    ? tenderTotals.allocations[0].method
    : tenderTotals.allocations.length > 1 ? "other" : defaultPaymentMethod;

  const createdAt = options.createdAt || new Date().toISOString();
  if (!Number.isFinite(Date.parse(createdAt))) {
    throw new Error("Offline sale ka creation time durust nahi.");
  }

  return {
    id,
    schemaVersion: 2,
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
      customerAddress: String(input.customerAddress || "").trim() || null,
      items,
      subtotal,
      discount,
      total: taxTotals.total,
      taxableBase: taxTotals.taxableBase,
      taxAmount: taxTotals.taxAmount,
      taxSettings: { enabled: taxEnabled, rate: taxRate, label: taxLabel, mode: taxMode },
      received: tenderTotals.applied,
      paymentAllocations: tenderTotals.allocations,
      cashReceived: tenderTotals.cashReceived,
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

/**
 * Convert a durable local outbox envelope into the server RPC payload.
 * The cached unit price is sent only as expected_unit_price; the database
 * remains authoritative for totals, discounts, stock, and all sale writes.
 */
export function buildOfflinePosReplayPayload(envelope) {
  if (!envelope || envelope.schemaVersion !== 2 || !envelope.id ||
      !envelope.businessId || !envelope.branchId || !envelope.userId ||
      !envelope.sale || !Array.isArray(envelope.sale.items) || envelope.sale.items.length === 0) {
    throw new Error("Offline sale record is incomplete or unsupported.");
  }
  if (envelope.status === "synced" || envelope.status === "conflict") {
    throw new Error("Only pending offline sales can be replayed automatically.");
  }
  const sale = envelope.sale;
  if (sale.voucherCode || sale.voucher_code) {
    throw new Error("Offline voucher redemption is not supported; resolve this sale online.");
  }
  const taxSettings = sale.taxSettings;
  if (!taxSettings || typeof taxSettings.enabled !== "boolean" ||
      !Number.isFinite(Number(taxSettings.rate)) || Number(taxSettings.rate) < 0 || Number(taxSettings.rate) > 100 ||
      typeof taxSettings.label !== "string" || taxSettings.label.length > 40 ||
      !["inclusive", "exclusive"].includes(taxSettings.mode) ||
      !Array.isArray(sale.paymentAllocations) ||
      !Number.isFinite(Number(sale.cashReceived))) {
    throw new Error("Offline sale tax settings or payment allocations are incomplete.");
  }
  const taxTotals = calculatePosTaxTotals({
    subtotal: Number(sale.subtotal),
    discount: Number(sale.discount || 0),
    enabled: taxSettings.enabled,
    rate: Number(taxSettings.rate),
    label: taxSettings.label,
    mode: taxSettings.mode
  });
  const tenderTotals = calculateSplitTender({
    total: taxTotals.total,
    allocations: sale.paymentAllocations,
    cashReceived: Number(sale.cashReceived)
  });
  if (Number(taxTotals.total.toFixed(2)) !== Number(Number(sale.total).toFixed(2)) ||
      Number(taxTotals.taxableBase.toFixed(2)) !== Number(Number(sale.taxableBase).toFixed(2)) ||
      Number(taxTotals.taxAmount.toFixed(2)) !== Number(Number(sale.taxAmount).toFixed(2)) ||
      Number(tenderTotals.applied.toFixed(2)) !== Number(Number(sale.received).toFixed(2))) {
    throw new Error("Offline sale tax or payment totals do not match the saved quote.");
  }

  const items = sale.items.map(item => {
    const productId = String(item?.productId || "").trim();
    const quantity = Number(item?.quantity);
    const expectedUnitPrice = Number(item?.unitPrice);
    if (!productId || !Number.isFinite(quantity) || quantity <= 0 ||
        !Number.isFinite(expectedUnitPrice) || expectedUnitPrice < 0 ||
        expectedUnitPrice > 999999999999 ||
        Number(expectedUnitPrice.toFixed(2)) !== expectedUnitPrice) {
      throw new Error("Offline sale item is missing a valid cached price or quantity.");
    }
    return {
      product_id: productId,
      quantity,
      expected_unit_price: expectedUnitPrice
    };
  });
  const subtotal = Number(sale.subtotal);
  const discount = Number(sale.discount || 0);
  const received = Number(sale.received);
  if (![subtotal, discount, received].every(Number.isFinite) ||
      subtotal < 0 || discount < 0 || discount > subtotal || received < 0) {
    throw new Error("Offline sale amounts are invalid.");
  }
  return {
    branch_id: envelope.branchId,
    customer_id: sale.customerId || null,
    customer_name: sale.customerName || null,
    customer_phone: sale.customerPhone || null,
    customer_address: sale.customerAddress || null,
    discount,
    manual_discount: discount,
    voucher_code: null,
    received: Number(sale.received || 0),
    payment_method: sale.paymentMethod || "cash",
    payment_allocations: sale.paymentAllocations.map(entry => ({
      method: String(entry.method || "").trim().toLowerCase(),
      amount: Number(entry.amount)
    })),
    cash_received: Number(sale.cashReceived || 0),
    expected_tax_settings: {
      enabled: taxSettings.enabled,
      rate: Number(taxSettings.rate),
      label: taxSettings.label,
      mode: taxSettings.mode
    },
    items
  };
}
