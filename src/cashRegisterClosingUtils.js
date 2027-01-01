const CASH_REGISTER_PAYMENT_METHODS = ["cash", "jazzcash", "easypaisa", "bank", "card", "other"];

export function getPakistanDateKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = type => parts.find(item => item.type === type)?.value || "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

export function getRequiredCashRegisterClosingMethods(ledgerSummary) {
  const required = new Set(["cash"]);
  for (const item of Array.isArray(ledgerSummary?.methods) ? ledgerSummary.methods : []) {
    const method = String(item?.payment_method || "").toLowerCase();
    if (CASH_REGISTER_PAYMENT_METHODS.includes(method) && Number(item?.balance || 0) !== 0) {
      required.add(method);
    }
  }
  return [...required];
}

export function validateCashRegisterClosing({ closingDate, closingCounts, closingHistory, ledgerSummary }) {
  // Never record a closing against an unknown/unavailable system balance.
  // The server recomputes the ledger too, but the operator must first see the
  // balance being reconciled so the count is meaningful and reviewable.
  if (!ledgerSummary || !Array.isArray(ledgerSummary.methods)) {
    return "Ledger summary load nahi hui. Refresh karein; balances ke baghair daily closing save nahi ho sakti.";
  }
  if (!closingDate) return "Closing date select karein.";
  if (closingDate > getPakistanDateKey()) return "Future date ki closing nahi ho sakti.";

  if ((Array.isArray(closingHistory) ? closingHistory : []).some(record => record?.closing_date === closingDate)) {
    return "Is date ki daily closing pehle se save hai. Duplicate closing nahi ho sakti.";
  }

  const requiredMethods = getRequiredCashRegisterClosingMethods(ledgerSummary);
  for (const method of requiredMethods) {
    const raw = closingCounts?.[method];
    if (raw === "" || raw === null || raw === undefined) {
      return method === "cash"
        ? "Daily closing ke liye physical cash count lazmi enter karein."
        : "Active account ka counted balance enter karein: " + method + ".";
    }
  }

  for (const method of CASH_REGISTER_PAYMENT_METHODS) {
    const raw = closingCounts?.[method];
    if (raw === "" || raw === null || raw === undefined) continue;
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999) {
      return "Counted amount durust nahi: " + method + ".";
    }
  }

  return "";
}
