function finiteNonNegative(value) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

export function getReturnableQuantity(line) {
  const sold = finiteNonNegative(line?.quantity);
  const returned = finiteNonNegative(line?.returnedQuantity);
  return Math.max(0, sold - returned);
}

export function getReturnLineAmounts(line, quantity) {
  const sold = finiteNonNegative(line?.quantity);
  const requestedQuantity = finiteNonNegative(quantity);
  const qty = Math.max(0, Math.min(getReturnableQuantity(line), Math.round(requestedQuantity * 1000) / 1000));
  const rawTotal = Number(line?.total ?? finiteNonNegative(line?.price) * sold);
  const rawCost = Number(line?.cost ?? finiteNonNegative(line?.purchasePrice) * sold);
  const lineTotal = Number.isFinite(rawTotal) ? Math.max(0, rawTotal) : 0;
  const lineCost = Number.isFinite(rawCost) ? Math.max(0, rawCost) : 0;
  const unitNet = sold > 0 ? lineTotal / sold : 0;
  const unitCost = sold > 0 ? lineCost / sold : 0;
  const amount = Number((unitNet * qty).toFixed(2));
  const cost = Number((unitCost * qty).toFixed(2));
  return {
    quantity: qty,
    amount,
    cost,
    profit: Number((amount - cost).toFixed(2))
  };
}

export function calculateReturnSettlement(sale, amount, { hasPriorReturns = false } = {}) {
  const rawReturnAmount = Number(amount ?? 0);
  const rawInvoiceTotal = Number(sale?.total ?? 0);
  const rawOutstanding = Number(sale?.remaining ?? 0);
  const rawReceived = Number(sale?.received ?? sale?.payment ?? 0);
  const rawChange = Number(sale?.changeGiven ?? sale?.change ?? 0);
  if (![rawReturnAmount, rawInvoiceTotal, rawOutstanding, rawReceived, rawChange].every(Number.isFinite) ||
      rawInvoiceTotal < 0 || rawOutstanding < 0 || rawReceived < 0 || rawChange < 0 ||
      rawChange > rawReceived || rawOutstanding > rawInvoiceTotal ||
      rawReceived - rawChange > rawInvoiceTotal) {
    return { ok: false, error: "Invoice amounts are invalid. Refresh the original invoice before processing this return." };
  }
  const returnAmount = Number(rawReturnAmount.toFixed(2));
  const invoiceTotal = rawInvoiceTotal;
  if (returnAmount <= 0 || returnAmount > invoiceTotal) {
    return { ok: false, error: "Return amount must be greater than zero and cannot exceed the remaining invoice total." };
  }

  const outstanding = rawOutstanding;
  const appliedToDue = Math.min(outstanding, returnAmount);
  const refundAmount = Number(Math.max(0, returnAmount - appliedToDue).toFixed(2));
  // The first return starts from original tender less checkout change.
  // After a prior return, the RPC has already reduced sales.received by the
  // paid refund; subtracting the original change again would double-count it.
  const receivedAfterChange = Math.max(
    0,
    rawReceived - (hasPriorReturns ? 0 : rawChange)
  );

  if (refundAmount > receivedAfterChange) {
    return { ok: false, error: "Refund exceeds the recorded amount received on this invoice." };
  }

  return {
    ok: true,
    appliedToDue: Number(appliedToDue.toFixed(2)),
    refundAmount,
    receivedAfterRefund: Number((receivedAfterChange - refundAmount).toFixed(2)),
    remainingDue: Number(Math.max(0, outstanding - appliedToDue).toFixed(2)),
    invoiceTotalAfterReturn: Number((invoiceTotal - returnAmount).toFixed(2))
  };
}


export function calculateExchangeSettlement(returnValue, replacementValue) {
  const rawReturned = Number(returnValue ?? 0);
  const rawReplacement = Number(replacementValue ?? 0);
  if (!Number.isFinite(rawReturned) || !Number.isFinite(rawReplacement) ||
      rawReturned <= 0 || rawReplacement <= 0) {
    return {
      ok: false,
      error: "Exchange return aur replacement dono ki value zero se zyada honi chahiye."
    };
  }

  const returned = Number(rawReturned.toFixed(2));
  const replacement = Number(rawReplacement.toFixed(2));
  const difference = Number((replacement - returned).toFixed(2));
  return {
    ok: true,
    returnValue: returned,
    replacementValue: replacement,
    difference,
    customerPays: Math.max(0, difference),
    customerCredit: Math.max(0, -difference)
  };
}
