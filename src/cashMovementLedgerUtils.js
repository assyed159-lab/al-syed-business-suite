function positive(value) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) && number > 0 ? Number(number.toFixed(2)) : 0;
}

function method(value) {
  return String(value || "Unspecified").trim() || "Unspecified";
}

function movement({ id, type, direction, amount, paymentMethod, date, reference, party, status = "posted", source }) {
  const value = positive(amount);
  if (!value) return null;
  return {
    id: String(id ?? source + "-" + reference),
    type,
    direction,
    amount: value,
    paymentMethod: method(paymentMethod),
    date: date || null,
    reference: reference || "",
    party: party || "",
    status,
    source
  };
}

/**
 * Reconstructs known local cash movements from existing operational records.
 * Pending refunds are deliberately excluded; a return is not a payout.
 * Unknown payment methods remain Unspecified rather than being guessed.
 */
export function buildCashMovementLedger({
  sales = [],
  purchases = [],
  expenses = [],
  supplierPayments = [],
  returns = [],
  manualTransactions = [],
  isInRange = () => true
} = {}) {
  const rows = [];
  // Returns reduce the sale's stored received amount immediately, even while
  // a manual refund is still pending. Restore every recorded refund here so
  // the original invoice receipt is reconstructed; only paid refunds below
  // become outgoing cash movements.
  const refundsBySale = new Map();
  for (const item of Array.isArray(returns) ? returns : []) {
    const key = String(item.saleId || "");
    refundsBySale.set(key, (refundsBySale.get(key) || 0) + positive(item.refundAmount));
  }

  for (const sale of Array.isArray(sales) ? sales : []) {
    const history = Array.isArray(sale.paymentHistory) ? sale.paymentHistory : [];
    const laterTotal = history.reduce((sum, item) => sum + positive(item.amount), 0);
    if (isInRange(sale)) {
      const initial = Math.max(0,
        positive(sale.received ?? sale.payment) -
        laterTotal -
        positive(sale.changeGiven ?? sale.change) +
        (refundsBySale.get(String(sale.id || "")) || 0)
      );
      const row = movement({
        id: sale.id + "-initial-receipt", type: "Sale receipt", direction: "in",
        amount: initial, paymentMethod: sale.paymentMethod, date: sale.date || sale.createdAt,
        reference: sale.id, party: sale.customer, source: "sale"
      });
      if (row) rows.push(row);
    }
    for (const payment of history) {
      if (!isInRange(payment)) continue;
      const row = movement({
        id: payment.id, type: "Customer collection", direction: "in",
        amount: payment.amount, paymentMethod: payment.method, date: payment.date,
        reference: sale.id, party: sale.customer, source: "customer_collection"
      });
      if (row) rows.push(row);
    }
  }

  for (const purchase of Array.isArray(purchases) ? purchases : []) {
    if (!isInRange(purchase)) continue;
    const row = movement({
      id: purchase.id + "-initial-payment", type: "Purchase payment", direction: "out",
      amount: purchase.paid, paymentMethod: purchase.paymentMethod, date: purchase.date || purchase.createdAt,
      reference: purchase.invoiceNo || purchase.id, party: purchase.supplier, source: "purchase"
    });
    if (row) rows.push(row);
  }

  for (const expense of Array.isArray(expenses) ? expenses : []) {
    if (!isInRange(expense)) continue;
    const row = movement({
      id: expense.id,
      type: "Operating expense",
      direction: "out",
      amount: expense.amount,
      paymentMethod: expense.paymentMethod || expense.method,
      date: expense.date || expense.createdAt,
      reference: expense.description || expense.category || expense.id,
      party: expense.category || "",
      source: "expense"
    });
    if (row) rows.push(row);
  }

  for (const payment of Array.isArray(supplierPayments) ? supplierPayments : []) {
    if (!isInRange(payment)) continue;
    const row = movement({
      id: payment.id, type: "Supplier payment", direction: "out",
      amount: payment.amount, paymentMethod: payment.method || payment.paymentMethod,
      date: payment.date || payment.createdAt, reference: payment.id,
      party: payment.supplier, source: "supplier_payment"
    });
    if (row) rows.push(row);
  }

  for (const item of Array.isArray(returns) ? returns : []) {
    const paid = ["paid", "refunded", "completed", "posted"].includes(String(item.refundStatus || "").toLowerCase());
    const payoutDate = item.refundedAt || item.date || item.createdAt;
    if (!paid || !isInRange({ ...item, date: payoutDate })) continue;
    const row = movement({
      id: item.id, type: "Customer refund", direction: "out",
      amount: item.refundAmount, paymentMethod: item.refundMethod,
      date: payoutDate,
      reference: item.saleId, party: item.customer, source: "customer_refund"
    });
    if (row) rows.push(row);
  }

  for (const item of Array.isArray(manualTransactions) ? manualTransactions : []) {
    if (item.status !== "approved" || !isInRange(item)) continue;
    const direction = item.transaction_type === "cash_in" ? "in" : item.transaction_type === "cash_out" ? "out" : null;
    if (!direction) continue;
    const row = movement({
      id: item.id, type: direction === "in" ? "Manual cash in" : "Manual cash out",
      direction, amount: item.amount, paymentMethod: "Cash",
      date: item.created_at, reference: item.reason, party: item.created_by,
      source: "cash_register"
    });
    if (row) rows.push(row);
  }

  return rows.sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime());
}

export function summarizeCashMovementLedger(rows = []) {
  const summary = (Array.isArray(rows) ? rows : []).reduce((result, row) => {
    const amount = positive(row.amount);
    if (row.direction === "in") result.cashIn += amount;
    if (row.direction === "out") result.cashOut += amount;
    return result;
  }, { cashIn: 0, cashOut: 0, net: 0 });
  summary.cashIn = Number(summary.cashIn.toFixed(2));
  summary.cashOut = Number(summary.cashOut.toFixed(2));
  summary.net = Number((summary.cashIn - summary.cashOut).toFixed(2));
  return summary;
}
