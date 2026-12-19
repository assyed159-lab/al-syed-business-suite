function amountInCents(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.round((number + Number.EPSILON) * 100));
}

/**
 * Summarizes authoritative posted ledger rows by payment account.
 * This does not consume the legacy reconstructed report rows.
 */
export function summarizeCashAccounts(entries = []) {
  const accounts = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || entry.status === "pending" || entry.status === "rejected") continue;
    const method = String(entry.payment_method || "").trim();
    if (!method) continue;
    const cents = amountInCents(entry.amount);
    if (!cents) continue;
    const current = accounts.get(method) || { paymentMethod: method, moneyIn: 0, moneyOut: 0, balance: 0, entries: 0 };
    if (entry.direction === "in") current.moneyIn += cents;
    else if (entry.direction === "out") current.moneyOut += cents;
    else continue;
    current.entries += 1;
    current.balance = current.moneyIn - current.moneyOut;
    accounts.set(method, current);
  }
  return [...accounts.values()]
    .sort((a, b) => a.paymentMethod.localeCompare(b.paymentMethod))
    .map(row => ({
      paymentMethod: row.paymentMethod,
      moneyIn: row.moneyIn / 100,
      moneyOut: row.moneyOut / 100,
      balance: row.balance / 100,
      entries: row.entries
    }));
}
