import React, { useEffect, useState } from "react";
import { getBusinessSubscriptionSummary } from "./supabase.js";
import { describeSubscriptionStatus } from "./subscriptionStatusUtils.js";

const cardStyle = {
  margin: "14px 20px 0",
  padding: "12px 15px",
  borderRadius: 10,
  border: "1px solid var(--border-color, #d8dee8)",
  background: "var(--card-bg, #fff)",
  color: "var(--text-primary, #172033)",
  fontSize: 13,
  lineHeight: 1.5
};

function dateLabel(value) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleDateString("en-PK");
}

function paymentMethodLabel(value) {
  return ({
    cash: "Cash",
    jazzcash: "JazzCash",
    easypaisa: "Easypaisa",
    bank_transfer: "Bank transfer"
  })[value] || value || "Payment";
}

export default function SubscriptionStatus({ businessId, online, onContact }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!businessId || !online) {
      setData(null);
      setError("");
      setLoading(false);
      return () => { active = false; };
    }
    setData(null);
    setLoading(true);
    setError("");
    getBusinessSubscriptionSummary().then(result => {
      if (active) setData(result);
    }).catch(err => {
      if (active) setError(err?.message || "Subscription status load nahi ho saka.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [businessId, online]);

  if (!online) return null;
  if (loading && !data && !error) {
    return <div role="status" style={cardStyle}>Subscription status load ho raha hai…</div>;
  }
  if (error) {
    return (
      <div role="status" style={{ ...cardStyle, borderColor: "#fed7aa", background: "#fff7ed", color: "#9a3412" }}>
        Subscription status verify nahi ho saka. {error}
      </div>
    );
  }

  const subscription = data?.subscription;
  const status = describeSubscriptionStatus(subscription);
  const tone = status.kind === "active" || status.kind === "trial"
    ? { borderColor: "#a7f3d0", background: "#ecfdf5", color: "#065f46" }
    : status.kind === "expiring"
      ? { borderColor: "#fcd34d", background: "#fffbeb", color: "#92400e" }
      : { borderColor: "#fda29b", background: "#fff1f0", color: "#b42318" };

  return (
    <section aria-label="Business subscription status" style={{ ...cardStyle, ...tone }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <strong>{status.label}</strong>
          <div>{status.detail}</div>
          {subscription && (
            <div style={{ marginTop: 3 }}>
              Plan: {String(subscription.plan_code || "Unknown").toUpperCase()} · Device limit: {Number(subscription.max_devices) || 1}
              {status.expiresAt ? " · Expires: " + dateLabel(status.expiresAt) : ""}
            </div>
          )}
        </div>
        {status.kind !== "active" && status.kind !== "trial" && (
          <button type="button" onClick={onContact} style={{
            border: "1px solid currentColor", borderRadius: 8, padding: "7px 10px",
            background: "transparent", color: "inherit", fontWeight: 700, cursor: "pointer"
          }}>Contact Al Syed</button>
        )}
      </div>
      {data?.payments?.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Recent subscription payments</summary>
          <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
            {data.payments.map(payment => (
              <div key={payment.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", borderTop: "1px solid rgba(100,116,139,.25)", paddingTop: 6 }}>
                <span>{paymentMethodLabel(payment.payment_method)} · {dateLabel(payment.approved_at)}{payment.payment_reference ? " · " + payment.payment_reference : ""}</span>
                <strong>Rs. {Number(payment.amount_pkr || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })}</strong>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
