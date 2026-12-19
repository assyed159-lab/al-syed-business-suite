const toCents = value => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  return Math.round((amount + Number.EPSILON) * 100);
};

export function validateSupplierPaymentAllocations({
  paymentAmount,
  supplierId,
  branchId,
  purchases = [],
  allocations = []
}) {
  const paymentCents = toCents(paymentAmount);
  if (!Number.isSafeInteger(paymentCents) || paymentCents <= 0) {
    return { valid: false, error: "Payment amount must be greater than zero." };
  }
  if (supplierId == null || branchId == null) {
    return { valid: false, error: "A supplier and branch are required." };
  }
  if (!Array.isArray(purchases) || !Array.isArray(allocations) || allocations.length === 0) {
    return { valid: false, error: "At least one purchase allocation is required." };
  }

  const purchaseById = new Map(purchases.map(p => [String(p.id), p]));
  const seen = new Set();
  const normalized = [];
  let allocatedCents = 0;

  for (const allocation of allocations) {
    const purchaseId = String(allocation?.purchaseId ?? "");
    const cents = toCents(allocation?.amount);
    if (!purchaseId || !Number.isSafeInteger(cents) || cents <= 0) {
      return { valid: false, error: "Every allocation needs a purchase and a positive amount." };
    }
    if (seen.has(purchaseId)) {
      return { valid: false, error: "A purchase can only appear once in an allocation." };
    }
    seen.add(purchaseId);

    const purchase = purchaseById.get(purchaseId);
    if (!purchase) {
      return { valid: false, error: "The selected purchase could not be found." };
    }
    if (String(purchase.supplierId) !== String(supplierId) ||
        String(purchase.branchId) !== String(branchId)) {
      return { valid: false, error: "Purchase supplier or branch does not match." };
    }

    const remainingCents = toCents(purchase.remaining);
    if (!Number.isSafeInteger(remainingCents) || remainingCents < 0) {
      return { valid: false, error: "Purchase outstanding balance is invalid." };
    }
    if (cents > remainingCents) {
      return { valid: false, error: "Allocation cannot exceed the purchase outstanding balance." };
    }

    allocatedCents += cents;
    normalized.push({ purchaseId, amount: cents / 100 });
  }

  if (allocatedCents !== paymentCents) {
    return { valid: false, error: "Allocations must equal the supplier payment amount." };
  }

  return { valid: true, allocations: normalized, totalAllocated: allocatedCents / 100 };
}
