export function describeSubscriptionStatus(subscription, now = Date.now()) {
  if (!subscription) {
    return { kind: "missing", label: "Subscription setup needs attention", detail: "No subscription record was found for this shop." };
  }
  const state = String(subscription.status || "").toLowerCase();
  const trialEnd = Date.parse(subscription.trial_ends_at || "");
  const paidEnd = Date.parse(subscription.current_period_ends_at || "");
  const legacy = subscription.legacy_grandfathered === true && state === "active";

  if (legacy && !Number.isFinite(paidEnd)) {
    return { kind: "active", label: "Legacy business access active", detail: "Your existing shop is on its grandfathered access record. Contact Al Syed Group for plan details." };
  }
  if (state === "trialing") {
    if (!Number.isFinite(trialEnd) || trialEnd <= now) {
      return { kind: "expired", label: "Free trial expired", detail: "Cloud sales and other operational changes are paused until a subscription is activated.", expiresAt: subscription.trial_ends_at || null };
    }
    if (trialEnd - now <= 7 * 24 * 60 * 60 * 1000) {
      return { kind: "expiring", label: "Free trial ending soon", detail: "Contact Al Syed Group to arrange your subscription before the trial ends.", expiresAt: subscription.trial_ends_at };
    }
    return { kind: "trial", label: "14-day free trial active", detail: "Your shop can use cloud operations while the trial remains active.", expiresAt: subscription.trial_ends_at };
  }
  if (state === "active") {
    if (!Number.isFinite(paidEnd) || paidEnd <= now) {
      return { kind: "expired", label: "Subscription expired", detail: "Cloud sales and other operational changes are paused until renewal.", expiresAt: subscription.current_period_ends_at || null };
    }
    if (paidEnd - now <= 7 * 24 * 60 * 60 * 1000) {
      return { kind: "expiring", label: "Subscription ending soon", detail: "Contact Al Syed Group to renew before access expires.", expiresAt: subscription.current_period_ends_at };
    }
    return { kind: "active", label: "Subscription active", detail: "Your shop subscription is active.", expiresAt: subscription.current_period_ends_at };
  }
  const labels = {
    expired: ["Subscription expired", "Renew your plan to resume cloud operations."],
    suspended: ["Subscription suspended", "Contact Al Syed Group to review your account."],
    cancelled: ["Subscription cancelled", "Contact Al Syed Group if you need to reactivate your shop."]
  };
  const [label, detail] = labels[state] || ["Subscription status unavailable", "Contact Al Syed Group to verify your shop entitlement."];
  return { kind: "expired", label, detail, expiresAt: subscription.current_period_ends_at || subscription.trial_ends_at || null };
}
