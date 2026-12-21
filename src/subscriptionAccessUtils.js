export function isBusinessSubscriptionExpired(subscription, now = Date.now()) {
  if (!subscription) return false;

  const status = String(subscription.status || "").toLowerCase();
  if (status === "trialing") {
    const end = Date.parse(subscription.trial_ends_at || "");
    return !Number.isFinite(end) || end <= now;
  }

  if (status === "active") {
    const end = Date.parse(subscription.current_period_ends_at || "");
    return !Number.isFinite(end) || end <= now;
  }

  return true;
}
