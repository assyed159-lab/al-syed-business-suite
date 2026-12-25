function finiteAmount(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

export function calculatePosCheckoutTotals({ items = [], discount = 0, received = 0 } = {}) {
  const subtotal = Number((Array.isArray(items) ? items : []).reduce((sum, item) => {
    const price = finiteAmount(item?.price);
    const quantity = finiteAmount(item?.quantity);
    return sum + price * quantity;
  }, 0).toFixed(2));
  const safeDiscount = Math.min(subtotal, Math.max(0, finiteAmount(discount)));
  const total = Number(Math.max(0, subtotal - safeDiscount).toFixed(2));
  const safeReceived = Math.max(0, finiteAmount(received));
  return {
    subtotal,
    total,
    remaining: Number(Math.max(0, total - safeReceived).toFixed(2)),
    change: Number(Math.max(0, safeReceived - total).toFixed(2))
  };
}
