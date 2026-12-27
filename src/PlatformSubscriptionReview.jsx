import React, { useCallback, useEffect, useState } from "react";
import { getPlatformPendingSubscriptionPayments, reviewPlatformSubscriptionPayment } from "./supabase.js";

const card = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18 };
const field = { width: "100%", boxSizing: "border-box", padding: 10, border: "1px solid #cbd5e1", borderRadius: 8 };
const date = value => value ? new Date(value).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" }) : "—";
const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });

export default function PlatformSubscriptionReview() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const pending = await getPlatformPendingSubscriptionPayments();
      setRows(Array.isArray(pending) ? pending : []);
    } catch (err) {
      setError(err.message || "Pending subscription payments load nahi ho sakin.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function review(event, payment) {
    event.preventDefault();
    const form = event.currentTarget;
    const decision = event.nativeEvent?.submitter?.value || "approved";
    const data = new FormData(form);
    if (decision === "approved") {
      const amount = Number(data.get("verified_amount"));
      const days = Number(data.get("period_days"));
      const devices = Number(data.get("max_devices"));
      if (!Number.isFinite(amount) || amount <= 0 ||
          !Number.isInteger(days) || days < 1 || days > 3660 ||
          !Number.isInteger(devices) || devices < 1 || devices > 100) {
        setError("Approval se pehle independently verified amount, valid subscription days aur device limit enter karein.");
        return;
      }
      if (!window.confirm("Confirm: kya aap ne payment provider/bank record se exact amount verify kar li hai aur ab subscription activate karni hai?")) return;
    }
    setBusyId(payment.id);
    setError("");
    setMessage("");
    try {
      await reviewPlatformSubscriptionPayment({
        paymentId: payment.id,
        decision,
        adminNote: data.get("admin_note"),
        verifiedAmount: data.get("verified_amount"),
        periodDays: data.get("period_days"),
        maxDevices: data.get("max_devices")
      });
      setMessage(decision === "approved"
        ? "Payment approve hui aur subscription activate ho gayi."
        : "Payment request reject kar di gayi.");
      await load();
    } catch (err) {
      setError(err.message || "Payment review complete nahi hui.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: 22, color: "#0f172a" }}>
      <header style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0 }}>Platform Subscription Review</h2>
        <p style={{ color: "#64748b", margin: "6px 0 0", lineHeight: 1.5 }}>
          Sirf trusted platform administrator. JazzCash, Easypaisa ya bank transaction ko provider/bank record se independently verify karne ke baad hi approve karein.
        </p>
      </header>
      {(error || message) && <div role="status" style={{ padding: 12, borderRadius: 9, marginBottom: 16, background: error ? "#fef2f2" : "#ecfdf5", color: error ? "#b91c1c" : "#047857" }}>{error || message}</div>}
      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0 }}>Pending Payment Requests</h3>
          <button type="button" onClick={load} disabled={loading || Boolean(busyId)} style={{ border: 0, borderRadius: 8, padding: "9px 14px", background: "#334155", color: "#fff", fontWeight: 700 }}>Refresh</button>
        </div>
        {loading ? <p>Loading pending requests...</p> : rows.length === 0 ? <p style={{ color: "#64748b" }}>Koi pending subscription payment nahi hai.</p> : (
          <div style={{ display: "grid", gap: 14, marginTop: 16 }}>
            {rows.map(payment => (
              <article key={payment.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <strong>{String(payment.requested_plan || "").toUpperCase()} · {money(payment.amount)}</strong>
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#92400e" }}>PENDING</span>
                </div>
                <p style={{ margin: "7px 0", fontSize: 13 }}>{payment.business_name || payment.business_id} · {String(payment.payment_method || "").toUpperCase()} · Ref: {payment.payment_reference}</p>
                <small style={{ color: "#64748b" }}>Submitted: {date(payment.created_at)} · Business ID: {payment.business_id}</small>
                {payment.payer_note && <p style={{ fontSize: 13, marginBottom: 0 }}>Customer note: {payment.payer_note}</p>}
                <form onSubmit={event => review(event, payment)} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginTop: 14 }}>
                  <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700 }}>Verified amount (PKR)
                    <input name="verified_amount" type="number" min="0.01" step="0.01" placeholder={String(payment.amount)} style={field} />
                  </label>
                  <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700 }}>Subscription days
                    <input name="period_days" type="number" min="1" max="3660" step="1" placeholder="Enter approved days" style={field} />
                  </label>
                  <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700 }}>Allowed devices
                    <input name="max_devices" type="number" min="1" max="100" step="1" placeholder="Enter device limit" style={field} />
                  </label>
                  <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, gridColumn: "1 / -1" }}>Admin note
                    <textarea name="admin_note" maxLength="500" rows="2" style={{ ...field, resize: "vertical" }} placeholder="Verification details / reason" />
                  </label>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", gridColumn: "1 / -1" }}>
                    <button type="submit" value="approved" disabled={Boolean(busyId)} style={{ border: 0, borderRadius: 8, padding: "10px 14px", background: "#047857", color: "#fff", fontWeight: 700 }}>{busyId === payment.id ? "Please wait..." : "Approve & Activate"}</button>
                    <button type="submit" value="rejected" disabled={Boolean(busyId)} style={{ border: 0, borderRadius: 8, padding: "10px 14px", background: "#b91c1c", color: "#fff", fontWeight: 700 }}>Reject</button>
                  </div>
                </form>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
