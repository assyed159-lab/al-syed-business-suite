function toCents(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const cents = Math.round((number + Number.EPSILON) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function applyCustomerPaymentToInvoice({ sale, amount, payment }) {
  if (!sale || typeof sale !== "object") return { ok: false, error: "invalid_sale" };
  const paymentCents = toCents(amount);
  const dueCents = toCents(sale.remaining);
  const receivedCents = toCents(sale.received ?? sale.payment ?? 0);
  if (!Number.isSafeInteger(paymentCents) || paymentCents <= 0 ||
      !Number.isSafeInteger(dueCents) || dueCents < 0 ||
      !Number.isSafeInteger(receivedCents) || receivedCents < 0) {
    return { ok: false, error: "invalid_amount" };
  }
  if (paymentCents > dueCents) return { ok: false, error: "exceeds_outstanding" };
  if (!payment || typeof payment !== "object" ||
      toCents(payment.amount) !== paymentCents ||
      !String(payment.id || "").trim() ||
      !String(payment.method || "").trim() ||
      !String(payment.date || "").trim()) {
    return { ok: false, error: "invalid_payment_record" };
  }

  return {
    ok: true,
    sale: {
      ...sale,
      received: (receivedCents + paymentCents) / 100,
      remaining: (dueCents - paymentCents) / 100,
      paymentHistory: [
        ...(Array.isArray(sale.paymentHistory) ? sale.paymentHistory : []),
        { ...payment, amount: paymentCents / 100 }
      ],
      lastPaymentAt: payment.date
    }
  };
}
