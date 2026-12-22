// Match PostgreSQL voucher expiry checks and Pakistan shop operating dates.
export function getPakistanBusinessDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const part = type => parts.find(item => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export const getLocalDateKey = getPakistanBusinessDateKey;

export function isValidDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function evaluateVoucher(voucher, voucherBase, today = getLocalDateKey()) {
  if (!voucher || typeof voucher !== "object") return { ok: false, reason: "invalid_discount" };
  if (voucher.active === false) return { ok: false, reason: "inactive" };

  if (voucher.expiresOn) {
    if (!isValidDateKey(voucher.expiresOn)) return { ok: false, reason: "invalid_expiry" };
    if (!isValidDateKey(today)) return { ok: false, reason: "invalid_expiry" };
    if (voucher.expiresOn < today) return { ok: false, reason: "expired" };
  }

  if (voucher.maxUses != null) {
    const maxUses = Number(voucher.maxUses);
    const usedCount = Number(voucher.usedCount ?? 0);
    if (!Number.isInteger(maxUses) || maxUses < 1) return { ok: false, reason: "invalid_limit" };
    if (!Number.isInteger(usedCount) || usedCount < 0) return { ok: false, reason: "invalid_usage" };
    if (usedCount >= maxUses) return { ok: false, reason: "limit_reached" };
  }

  const value = Number(voucher.value);
  const minPurchase = Number(voucher.minPurchase ?? 0);
  const base = Number(voucherBase);
  if (!Number.isFinite(minPurchase) || minPurchase < 0) return { ok: false, reason: "invalid_minimum" };
  if (!Number.isFinite(base) || base < 0) return { ok: false, reason: "invalid_total" };
  if (!["percent", "fixed"].includes(voucher.type) || !Number.isFinite(value) || value <= 0 || (voucher.type === "percent" && value > 100)) {
    return { ok: false, reason: "invalid_discount" };
  }
  if (base < minPurchase) return { ok: false, reason: "minimum_not_met" };

  const rawDiscount = voucher.type === "percent" ? base * value / 100 : value;
  const discount = Number(Math.min(base, rawDiscount).toFixed(2));
  if (!Number.isFinite(discount) || discount <= 0) return { ok: false, reason: "no_discount" };
  return { ok: true, discount };
}


// Voucher redemption rows reference their voucher and must remain auditable.
// Only vouchers with a verified zero-use count can be deleted; used vouchers
// should be deactivated instead of removed.
export function isVoucherUnusedForDeletion(voucher) {
  const usedCount = Number(voucher?.usedCount ?? 0);
  return Number.isInteger(usedCount) && usedCount === 0;
}
