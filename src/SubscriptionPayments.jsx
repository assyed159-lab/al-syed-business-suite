import React, { useCallback, useEffect, useState } from "react";
import {
  getBusinessSubscription,
  getBusinessSubscriptionPayments,
  submitBusinessSubscriptionPayment
} from "./supabase.js";

const card = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: 18
};
const field = {
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 12px",
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  fontSize: 14,
  background: "#fff"
};
const primary = {
  border: 0,
  borderRadius: 8,
  padding: "11px 16px",
  background: "#0f766e",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer"
};
const date = value => value
  ? new Date(value).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" })
  : "—";
const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const methodName = value => ({
  jazzcash: "JazzCash",
  easypaisa: "Easypaisa",
  bank: "Bank Transfer",
}[value] || value);
const statusStyle = status => ({
  display: "inline-block",
  borderRadius: 20,
  padding: "4px 9px",
  fontSize: 11,
  fontWeight: 800,
  textTransform: "uppercase",
  background: status === "approved" ? "#dcfce7" : status === "rejected" ? "#fee2e2" : "#fef3c7",
  color: status === "approved" ? "#166534" : status === "rejected" ? "#991b1b" : "#92400e"
});

export default function SubscriptionPayments() {
  const [subscription, setSubscription] = useState(null);
  const [payments, setPayments] = useState([]);
  const [plan, setPlan] = useState("basic");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("jazzcash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [license, history] = await Promise.all([
        getBusinessSubscription(),
        getBusinessSubscriptionPayments()
      ]);
      setSubscription(license);
      setPayments(Array.isArray(history) ? history : []);
    } catch (err) {
      setError(err.message || "Subscription details load nahi ho sakin.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (subscription?.plan_code === "basic" || subscription?.plan_code === "pro") {
      setPlan(subscription.plan_code);
    }
  }, [subscription?.plan_code]);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await submitBusinessSubscriptionPayment({
        requestedPlan: plan,
        amount,
        paymentMethod: method,
        paymentReference: reference,
        payerNote: note
      });
      setMessage("Payment request submit ho gayi. Verification ke baad status update hoga.");
      setAmount("");
      setReference("");
      setNote("");
      await load();
    } catch (err) {
      setError(err.message || "Payment request submit nahi ho saki.");
    } finally {
      setSaving(false);
    }
  }

  const activeTrial = subscription?.status === "trialing" &&
    new Date(subscription.trial_ends_at).getTime() > Date.now();
  const periodLabel = subscription?.status === "active" ? "Subscription end" : subscription?.status === "trialing" ? "Trial end" : "Activation";
  const periodValue = subscription?.status === "active" ? date(subscription.current_period_ends_at) : subscription?.status === "trialing" ? date(subscription.trial_ends_at) : "Payment required";

  return (
    <div style={{ maxWidth: 1050, margin: "0 auto", padding: 22, color: "#0f172a" }}>
      <header style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0 }}>Subscription & Payments</h2>
        <p style={{ color: "#64748b", margin: "6px 0 0" }}>
          Apne shop ka trial aur paid subscription request manage karein.
        </p>
      </header>

      {(error || message) && (
        <div role="status" style={{
          padding: 12, borderRadius: 9, marginBottom: 16,
          background: error ? "#fef2f2" : "#ecfdf5",
          color: error ? "#b91c1c" : "#047857"
        }}>{error || message}</div>
      )}

      <section style={{ ...card, marginBottom: 18 }}>
        <h3 style={{ marginTop: 0 }}>Current Plan</h3>
        {loading ? <p>Loading...</p> : subscription ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
            <div><small style={{ color: "#64748b" }}>Plan</small><div style={{ fontWeight: 800 }}>{subscription.plan_code}</div></div>
            <div><small style={{ color: "#64748b" }}>Status</small><div style={{ fontWeight: 800 }}>{subscription.status}</div></div>
            <div><small style={{ color: "#64748b" }}>Device limit</small><div style={{ fontWeight: 800 }}>{subscription.max_devices}</div></div>
            <div><small style={{ color: "#64748b" }}>{periodLabel}</small><div style={{ fontWeight: 800 }}>{periodValue}</div></div>
          </div>
        ) : <p style={{ color: "#64748b" }}>Subscription record abhi available nahi.</p>}
        {activeTrial && <p style={{ color: "#047857", marginBottom: 0, fontSize: 13 }}>Aapka 14-day free trial active hai.</p>}
        {subscription?.status === "pending" && <p role="status" style={{ color: "#92400e", marginBottom: 0, fontSize: 13 }}>Yeh additional shop paid license par hai. Is par free trial nahi hai; verified payment approve hone tak shop operational access se blocked rahega.</p>}
      </section>

      <section style={{ ...card, marginBottom: 18 }}>
        <h3 style={{ marginTop: 0 }}>Request Paid Subscription</h3>
        <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6 }}>
          JazzCash, Easypaisa ya Bank Transfer ka transaction reference submit karein. Payment verify hone tak plan active nahi hoga.
        </p>
        <p role="note" style={{ color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: 11, fontSize: 12, lineHeight: 1.5 }}>
          Official plan prices aur payment account details abhi app mein configure nahi hain. Al Syed Group se official amount aur verified payment details milne se pehle paisay transfer na karein.
        </p>
        <form onSubmit={submit} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>
            Subscription plan
            <select value={plan} onChange={event => setPlan(event.target.value)} style={field}>
              <option value="basic">Basic</option>
              <option value="pro">Pro</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>
            Paid amount (PKR)
            <input type="number" min="1" max="999999999999.99" step="0.01" required value={amount} onChange={event => setAmount(event.target.value)} placeholder="Confirmed amount" style={field} />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>
            Payment method
            <select value={method} onChange={event => setMethod(event.target.value)} style={field}>
              <option value="jazzcash">JazzCash</option>
              <option value="easypaisa">Easypaisa</option>
              <option value="bank">Bank Transfer</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700 }}>
            Transaction / reference number
            <input required minLength={4} maxLength={120} value={reference} onChange={event => setReference(event.target.value)} placeholder="Enter transaction ID" style={field} />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 700, gridColumn: "1 / -1" }}>
            Note (optional)
            <textarea maxLength={500} value={note} onChange={event => setNote(event.target.value)} placeholder="Payment date or any details" rows={3} style={{ ...field, resize: "vertical" }} />
          </label>
          <div style={{ gridColumn: "1 / -1" }}>
            <button type="submit" disabled={saving || loading} style={{ ...primary, opacity: saving || loading ? .65 : 1 }}>
              {saving ? "Submitting..." : "Submit Payment Request"}
            </button>
          </div>
        </form>
      </section>

      <section style={card}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0 }}>Payment Request History</h3>
          <button type="button" onClick={load} disabled={loading} style={{ ...primary, background: "#334155" }}>Refresh</button>
        </div>
        {loading ? <p>Loading payment history...</p> : payments.length === 0 ? (
          <p style={{ color: "#64748b" }}>Abhi koi payment request submit nahi hui.</p>
        ) : (
          <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
            {payments.map(payment => (
              <article key={payment.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <strong>{payment.requested_plan.toUpperCase()} · {money(payment.amount)}</strong>
                  <span style={statusStyle(payment.status)}>{payment.status}</span>
                </div>
                <p style={{ margin: "8px 0 4px", fontSize: 13 }}>{methodName(payment.payment_method)} · Ref: {payment.payment_reference}</p>
                <small style={{ color: "#64748b" }}>Submitted: {date(payment.created_at)}</small>
                {payment.admin_note && <p style={{ margin: "8px 0 0", fontSize: 13 }}>Admin note: {payment.admin_note}</p>}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
