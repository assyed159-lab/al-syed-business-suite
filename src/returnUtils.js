export function getReturnableQuantity(line) {
  const sold = Math.max(0, Number(line?.quantity || 0));
  const returned = Math.max(0, Number(line?.returnedQuantity || 0));
  return Math.max(0, sold - returned);
}

export function getReturnLineAmounts(line, quantity) {
  const sold = Math.max(0, Number(line?.quantity || 0));
  const qty = Math.max(0, Math.min(getReturnableQuantity(line), Math.round((Number(quantity) || 0) * 1000) / 1000));
  const lineTotal = Number(line?.total ?? Number(line?.price || 0) * sold);
  const lineCost = Number(line?.cost ?? Number(line?.purchasePrice || 0) * sold);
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

export function calculateReturnSettlement(sale, amount) {
  const returnAmount = Number(Number(amount || 0).toFixed(2));
  const invoiceTotal = Math.max(0, Number(sale?.total || 0));
  if (!Number.isFinite(returnAmount) || returnAmount <= 0 || returnAmount > invoiceTotal) {
    return { ok: false, error: "Return amount must be greater than zero and cannot exceed the remaining invoice total." };
  }

  const outstanding = Math.max(0, Number(sale?.remaining || 0));
  const appliedToDue = Math.min(outstanding, returnAmount);
  const refundAmount = Number(Math.max(0, returnAmount - appliedToDue).toFixed(2));
  const receivedAfterChange = Math.max(
    0,
    Number(sale?.received ?? sale?.payment ?? 0) - Number(sale?.changeGiven ?? sale?.change ?? 0)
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
  const returned = Number(Number(returnValue || 0).toFixed(2));
  const replacement = Number(Number(replacementValue || 0).toFixed(2));
  if (
    !Number.isFinite(returned) ||
    !Number.isFinite(replacement) ||
    returned <= 0 ||
    replacement <= 0
  ) {
    return {
      ok: false,
      error: "Exchange return aur replacement dono ki value zero se zyada honi chahiye."
    };
  }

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
