const money = value => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const roundMoney = value => Number((Math.round((money(value) + Number.EPSILON) * 100) / 100).toFixed(2));

export function calculatePosTaxTotals({
  subtotal = 0,
  discount = 0,
  enabled = false,
  rate = 0,
  label = "Tax",
  mode = "exclusive"
} = {}) {
  const safeSubtotal = Math.max(0, roundMoney(subtotal));
  const safeDiscount = Math.min(safeSubtotal, Math.max(0, roundMoney(discount)));
  const discountedAmount = roundMoney(safeSubtotal - safeDiscount);
  const safeRate = Math.max(0, Math.min(100, money(rate)));
  const safeMode = mode === "inclusive" ? "inclusive" : "exclusive";
  const active = enabled === true && safeRate > 0;
  const taxableBase = !active
    ? discountedAmount
    : safeMode === "inclusive"
      ? roundMoney(discountedAmount / (1 + safeRate / 100))
      : discountedAmount;
  const taxAmount = active
    ? roundMoney(safeMode === "inclusive" ? discountedAmount - taxableBase : taxableBase * safeRate / 100)
    : 0;
  const total = roundMoney(safeMode === "inclusive" ? discountedAmount : discountedAmount + taxAmount);

  return {
    subtotal: safeSubtotal,
    discount: safeDiscount,
    discountedAmount,
    taxableBase,
    taxRate: active ? safeRate : 0,
    taxLabel: String(label || "Tax").trim().slice(0, 40) || "Tax",
    taxMode: safeMode,
    taxAmount,
    total
  };
}

/**
 * Distributes a sale-level tax amount over discounted line values.
 * Largest-remainder allocation keeps the sum equal to the exact invoice tax.
 */
export function allocatePosTaxToLines(lines = [], taxAmount = 0, mode = "exclusive") {
  const source = Array.isArray(lines) ? lines : [];
  const safeTax = Math.max(0, roundMoney(taxAmount));
  const weights = source.map(line => Math.max(0, roundMoney(line?.amount)));
  const totalWeight = roundMoney(weights.reduce((sum, value) => sum + value, 0));
  if (!source.length) return [];
  if (safeTax === 0 || totalWeight === 0) return source.map((line, index) => ({
    ...line,
    taxAmount: 0,
    taxInclusiveTotal: roundMoney(weights[index])
  }));

  const rawCents = weights.map(weight => safeTax * weight / totalWeight * 100);
  const cents = rawCents.map(value => Math.floor(value + 1e-8));
  const remainingCents = Math.round(safeTax * 100) - cents.reduce((sum, value) => sum + value, 0);
  const priority = rawCents
    .map((value, index) => ({ index, fraction: value - Math.floor(value + 1e-8) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < remainingCents; i += 1) {
    cents[priority[i % priority.length].index] += 1;
  }

  return source.map((line, index) => {
    const amount = roundMoney(cents[index] / 100);
    return {
      ...line,
      taxAmount: amount,
      taxInclusiveTotal: mode === "inclusive" ? weights[index] : roundMoney(weights[index] + amount)
    };
  });
}

/**
 * Allocates original invoice-line tax to a partial return using cumulative
 * quantity rounding. Repeated partial returns therefore sum to the exact
 * original line tax, independent of how the quantity is split.
 */
export function allocatePosLineTaxForReturn({
  lineTaxAmount = 0,
  soldQuantity = 0,
  alreadyReturnedQuantity = 0,
  returnQuantity = 0
} = {}) {
  const taxCents = Math.max(0, Math.round(roundMoney(lineTaxAmount) * 100));
  const sold = money(soldQuantity);
  const returned = money(alreadyReturnedQuantity);
  const quantity = money(returnQuantity);
  if (!Number.isFinite(sold) || !Number.isFinite(returned) || !Number.isFinite(quantity) ||
      sold <= 0 || returned < 0 || quantity <= 0 ||
      returned + quantity > sold + 1e-9) {
    throw new RangeError("Return quantity must be positive and cannot exceed the unreturned invoice quantity.");
  }
  const cumulativeBefore = Math.round(taxCents * returned / sold);
  const cumulativeAfter = Math.round(taxCents * (returned + quantity) / sold);
  return roundMoney((cumulativeAfter - cumulativeBefore) / 100);
}

const METHODS = new Set(["cash", "jazzcash", "easypaisa", "bank", "card", "other"]);

/**
 * Validates tender allocations separately from physical cash tendered.
 * allocations are amounts applied to the invoice; cashReceived is the
 * physical cash handed over and is the only source of change.
 */
export function calculateSplitTender({ total = 0, allocations = [], cashReceived = 0 } = {}) {
  const MAX_PAYMENT_AMOUNT = 999999999999;
  const rawInvoiceTotal = Number(total ?? 0);
  if (!Number.isFinite(rawInvoiceTotal) || rawInvoiceTotal < 0 || rawInvoiceTotal > MAX_PAYMENT_AMOUNT) {
    throw new RangeError("Invoice total must be a finite non-negative amount within the supported limit.");
  }
  const invoiceTotal = roundMoney(rawInvoiceTotal);
  if (!Number.isFinite(invoiceTotal) || invoiceTotal > MAX_PAYMENT_AMOUNT) {
    throw new RangeError("Invoice total exceeds the supported payment limit.");
  }
  if (!Array.isArray(allocations) || allocations.length > 10) {
    throw new TypeError("Payment allocations must be an array of at most 10 entries.");
  }

  const normalized = allocations.map((entry, index) => {
    const method = String(entry?.method || "").trim().toLowerCase();
    const rawAmount = Number(entry?.amount ?? 0);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > MAX_PAYMENT_AMOUNT) {
      throw new TypeError("Each payment needs a supported method and a positive finite amount within the supported limit.");
    }
    const amount = roundMoney(rawAmount);
    if (!METHODS.has(method) || amount <= 0 || !Number.isFinite(amount)) {
      throw new TypeError("Each payment needs a supported method and a positive amount.");
    }
    return { method, amount, allocationIndex: index };
  });

  const applied = roundMoney(normalized.reduce((sum, entry) => sum + entry.amount, 0));
  if (applied > invoiceTotal) {
    throw new RangeError("Payment allocations cannot exceed the invoice total.");
  }

  const cashApplied = roundMoney(normalized
    .filter(entry => entry.method === "cash")
    .reduce((sum, entry) => sum + entry.amount, 0));
  const rawCashReceived = Number(cashReceived ?? 0);
  if (!Number.isFinite(rawCashReceived) || rawCashReceived < 0 || rawCashReceived > MAX_PAYMENT_AMOUNT) {
    throw new RangeError("Cash received must be a finite non-negative amount within the supported limit.");
  }
  const physicalCashReceived = roundMoney(rawCashReceived);
  if (!Number.isFinite(physicalCashReceived) || physicalCashReceived > MAX_PAYMENT_AMOUNT) {
    throw new RangeError("Cash received exceeds the supported payment limit.");
  }
  if (physicalCashReceived < cashApplied) {
    throw new RangeError("Cash received cannot be less than the cash allocation.");
  }
  if (cashApplied === 0 && physicalCashReceived > 0) {
    throw new RangeError("Physical cash received requires a cash payment allocation.");
  }

  return {
    allocations: normalized,
    applied,
    cashApplied,
    cashReceived: physicalCashReceived,
    remaining: roundMoney(invoiceTotal - applied),
    change: roundMoney(physicalCashReceived - cashApplied)
  };
}
