const ACTIVE_STATUSES = new Set(["active", "trialing", "legacy_active"]);
const DAY_MS = 24 * 60 * 60 * 1000;

function expiryTimestamp(shop) {
  const value = shop?.current_period_ends_at || shop?.trial_ends_at;
  if (!value) return null;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function getPlatformAdminSummary(shops = [], now = Date.now()) {
  const rows = Array.isArray(shops) ? shops : [];
  let approvedRevenue = 0;
  let cashReceived = 0;
  let pendingPayments = 0;

  for (const shop of rows) {
    for (const payment of Array.isArray(shop?.payments) ? shop.payments : []) {
      const amount = Number(payment?.amount);
      if (payment?.status === "pending") pendingPayments += 1;
      if (payment?.status !== "approved" || !Number.isFinite(amount) || amount <= 0) continue;
      approvedRevenue += amount;
      if (payment.payment_method === "cash") cashReceived += amount;
    }
  }

  return {
    totalShops: rows.length,
    manualRegistrations: rows.filter(shop => shop.registration_source === "manual").length,
    activeShops: rows.filter(shop => ACTIVE_STATUSES.has(shop.subscription_status)).length,
    suspendedShops: rows.filter(shop => shop.subscription_status === "suspended").length,
    expiredShops: rows.filter(shop => {
      if (shop.subscription_status === "suspended") return false;
      const expiry = expiryTimestamp(shop);
      return shop.subscription_status === "expired" || (expiry !== null && expiry < now);
    }).length,
    pendingInvitations: rows.filter(shop => shop.invitation_pending === true).length,
    pendingPayments,
    approvedRevenue: Number(approvedRevenue.toFixed(2)),
    cashReceived: Number(cashReceived.toFixed(2)),
    expiringSoon: rows.filter(shop => {
      if (!ACTIVE_STATUSES.has(shop.subscription_status)) return false;
      const expiry = expiryTimestamp(shop);
      return expiry !== null && expiry >= now && expiry <= now + 7 * DAY_MS;
    }).length
  };
}

export function filterPlatformAdminShops(shops = [], query = "", filter = "all", now = Date.now()) {
  const rows = Array.isArray(shops) ? shops : [];
  const term = String(query || "").trim().toLowerCase();

  return rows.filter(shop => {
    if (term) {
      const searchable = [
        shop.shop_name, shop.owner_name, shop.owner_email, shop.mobile, shop.address
      ].filter(Boolean).join(" ").toLowerCase();
      if (!searchable.includes(term)) return false;
    }

    const expiry = expiryTimestamp(shop);
    const isExpired = shop.subscription_status === "expired" ||
      (shop.subscription_status !== "suspended" && expiry !== null && expiry < now);

    switch (filter) {
      case "active":
        return ACTIVE_STATUSES.has(shop.subscription_status);
      case "expired":
        return isExpired;
      case "suspended":
        return shop.subscription_status === "suspended";
      case "manual":
        return shop.registration_source === "manual";
      case "online":
        return shop.registration_source === "online";
      case "pending_invitation":
        return shop.invitation_pending === true;
      case "pending_payment":
        return (Array.isArray(shop.payments) ? shop.payments : []).some(payment => payment.status === "pending");
      default:
        return true;
    }
  });
}


export function parseVerifiedPaymentAmount(value) {
  const normalized = String(value ?? "").trim();
  if (!normalized) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount > 0 && amount <= 9999999999.99
    ? Number(amount.toFixed(2))
    : null;
}
