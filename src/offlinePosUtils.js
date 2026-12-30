export function isOfflinePosCheckoutEnabled(value) {
  return value === true || String(value ?? "").trim().toLowerCase() === "true";
}

import { calculateSplitTender } from "./posTaxSplitTenderUtils.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const toMinorUnits = value => Math.round((value + Number.EPSILON) * 100);
const roundMoney = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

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
      discount > subtotal || total > subtotal - discount) {
    throw new Error("Offline sale ki payment amounts durust nahi.");
  }

  const calculatedSubtotal = toMinorUnits(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
  if (calculatedSubtotal !== toMinorUnits(subtotal)) {
    throw new Error("Offline sale ka subtotal product quantities aur prices se match nahi karta.");
  }
  if (toMinorUnits(total) !== toMinorUnits(subtotal) - toMinorUnits(discount)) {
    throw new Error("Offline sale ka total subtotal minus discount se match nahi karta.");
  }

  const paymentMethodInput = String(input.paymentMethod || "cash").trim().toLowerCase();
  const paymentMethod = paymentMethodInput === "bank transfer" ? "bank" : paymentMethodInput;
  if (!["cash", "card", "jazzcash", "easypaisa", "bank", "other"].includes(paymentMethod)) {
    throw new Error("Offline sale ka payment method supported nahi.");
  }

  const paymentAllocationsInput = Array.isArray(input.paymentAllocations)
    ? input.paymentAllocations
    : received > 0
      ? [{ method: paymentMethod, amount: Math.min(received, total) }]
      : [];
  const cashReceivedInput = input.cashReceived === undefined
    ? (paymentMethod === "cash" ? received : 0)
    : input.cashReceived;
  const splitTender = calculateSplitTender({
    total,
    allocations: paymentAllocationsInput,
    cashReceived: cashReceivedInput
  });
  const normalizedPaymentMethod = splitTender.allocations.length === 1
    ? splitTender.allocations[0].method
    : splitTender.allocations.length > 1 ? "other" : paymentMethod;

  const tax = input.expectedTaxSettings || { enabled: false, rate: 0, label: "Tax", mode: "exclusive" };
  const expectedTaxSettings = {
    enabled: tax.enabled === true,
    rate: Number(tax.rate ?? 0),
    label: String(tax.label || "Tax").trim(),
    mode: tax.mode === "inclusive" ? "inclusive" : "exclusive"
  };
  if (!Number.isFinite(expectedTaxSettings.rate) || expectedTaxSettings.rate < 0 ||
      expectedTaxSettings.rate > 100 || !expectedTaxSettings.label || expectedTaxSettings.label.length > 40 ||
      !["inclusive", "exclusive"].includes(expectedTaxSettings.mode)) {
    throw new Error("Offline sale ke captured tax settings durust nahi.");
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
      customerAddress: String(input.customerAddress || "").trim() || null,
      items,
      subtotal,
      discount,
      total,
      received: splitTender.applied,
      paymentMethod: normalizedPaymentMethod,
      paymentAllocations: splitTender.allocations.map(({ method, amount }) => ({ method, amount })),
      cashReceived: splitTender.cashReceived,
      expectedTaxSettings
    }
  };
}

export function getOfflineSalePaymentSummary(sale = {}) {
  try {
    const total = roundMoney(Number(sale.total || 0));
    const received = Number(sale.received || 0);
    const legacyMethod = sale.paymentMethod || "cash";
    const hasExplicitAllocations = Array.isArray(sale.paymentAllocations);
    const allocations = hasExplicitAllocations
      ? sale.paymentAllocations
      : received > 0
        ? [{ method: legacyMethod, amount: Math.min(received, total) }]
        : [];
    const cashReceived = sale.cashReceived === undefined
      ? (legacyMethod === "cash" ? received : 0)
      : Number(sale.cashReceived);
    return calculateSplitTender({ total, allocations, cashReceived });
  } catch {
    return null;
  }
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
  if (!envelope || envelope.schemaVersion !== 1 || !envelope.id ||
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
  const legacyPaymentMethod = sale.paymentMethod || "cash";
  const hasExplicitAllocations = Array.isArray(sale.paymentAllocations);
  const allocations = hasExplicitAllocations
    ? sale.paymentAllocations
    : received > 0
      ? [{ method: legacyPaymentMethod, amount: Math.min(received, roundMoney(subtotal - discount)) }]
      : [];
  const cashReceived = sale.cashReceived === undefined
    ? (legacyPaymentMethod === "cash" ? received : 0)
    : Number(sale.cashReceived);
  const tender = calculateSplitTender({
    total: roundMoney(subtotal - discount),
    allocations,
    cashReceived
  });
  if (hasExplicitAllocations && roundMoney(tender.applied) !== roundMoney(received)) {
    throw new Error("Offline sale payment allocations do not match the captured received amount.");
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
    received: tender.applied,
    payment_method: sale.paymentMethod || "cash",
    payment_allocations: tender.allocations.map(({ method, amount }) => ({ method, amount })),
    cash_received: tender.cashReceived,
    expected_tax_settings: sale.expectedTaxSettings || { enabled: false, rate: 0, label: "Tax", mode: "exclusive" },
    items
  };
}
