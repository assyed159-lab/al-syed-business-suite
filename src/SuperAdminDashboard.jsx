import React, { useCallback, useEffect, useRef, useState } from "react";
import { filterPlatformAdminShops, getPlatformAdminSummary, parseVerifiedPaymentAmount } from "./platformAdminUtils.js";
import {
  getPlatformAdminShops,
  registerShopManually,
  managePlatformShop,
  reviewPlatformSubscriptionPayment
} from "./supabase.js";

const panel = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 14,
  padding: 18,
  boxShadow: "0 4px 16px rgba(15,23,42,.04)"
};
const field = {
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 12px",
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  fontSize: 14,
  background: "#fff",
  color: "#0f172a"
};
const primary = {
  border: 0,
  borderRadius: 8,
  padding: "11px 15px",
  background: "#0f766e",
  color: "#fff",
  fontWeight: 750,
  cursor: "pointer"
};
const secondary = {
  ...primary,
  background: "#334155"
};
const date = value => value
  ? new Date(value).toLocaleDateString("en-PK", { day: "2-digit", month: "short", year: "numeric" })
  : "—";
const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const methodName = value => ({
  jazzcash: "JazzCash",
  easypaisa: "Easypaisa",
  bank: "Bank Transfer",
  cash: "Cash",
  other: "Other"
}[value] || value || "—");
const statusColor = status => ({
  active: ["#dcfce7", "#166534"],
  trialing: ["#dbeafe", "#1d4ed8"],
  suspended: ["#fee2e2", "#991b1b"],
  expired: ["#fef3c7", "#92400e"],
  cancelled: ["#f1f5f9", "#475569"]
}[status] || ["#f1f5f9", "#475569"]);

function makeRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  throw new Error("Secure request ID generate nahi ho saka. Updated browser use karein.");
}

function requestFingerprint(value) {
  const input = JSON.stringify(value);
  const seeds = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  const multipliers = [0x01000193, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f];
  return seeds.map((seed, index) => {
    let hash = seed;
    for (let i = 0; i < input.length; i += 1) {
      hash = Math.imul(hash ^ input.charCodeAt(i), multipliers[index]);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }).join("");
}

function getStableRequestId(storageKey, fallbackRef) {
  if (fallbackRef.current) return fallbackRef.current;
  try {
    const saved = window.sessionStorage.getItem(storageKey);
    if (saved) {
      fallbackRef.current = saved;
      return saved;
    }
    const created = makeRequestId();
    window.sessionStorage.setItem(storageKey, created);
    fallbackRef.current = created;
    return created;
  } catch {
    fallbackRef.current = makeRequestId();
    return fallbackRef.current;
  }
}

function clearStableRequestId(storageKey, fallbackRef) {
  fallbackRef.current = null;
  try { window.sessionStorage.removeItem(storageKey); } catch { /* storage may be unavailable */ }
}

function Field({ label, children, wide = false }) {
  return (
    <label style={{ display: "grid", gap: 6, minWidth: 0, gridColumn: wide ? "1 / -1" : undefined }}>
      <span style={{ color: "#334155", fontSize: 12, fontWeight: 750 }}>{label}</span>
      {children}
    </label>
  );
}

function Status({ value }) {
  const [background, color] = statusColor(value);
  return <span style={{ display: "inline-block", borderRadius: 20, padding: "4px 9px", background, color, fontSize: 11, fontWeight: 800, textTransform: "uppercase" }}>{value || "Unknown"}</span>;
}

export default function SuperAdminDashboard() {
  const [shops, setShops] = useState([]);
  const [shopSearch, setShopSearch] = useState("");
  const [shopFilter, setShopFilter] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [approvalPayment, setApprovalPayment] = useState(null);
  const [verifiedAmountInput, setVerifiedAmountInput] = useState("");
  const [form, setForm] = useState({
    shopName: "", ownerName: "", email: "", mobile: "", address: "",
    planCode: "basic", periodDays: "30", paymentMethod: "cash",
    amountReceived: "", paymentReference: "", registrationNotes: ""
  });
  const [manage, setManage] = useState({
    planCode: "basic", periodDays: "30", maxDevices: "1",
    amount: "", paymentMethod: "cash", paymentReference: "", note: ""
  });
  const registrationRequestId = useRef(null);
  const registrationRequestKey = useRef("");
  const actionRequestIds = useRef(new Map());

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const rows = await getPlatformAdminShops();
      setShops(rows);
      setSelectedId(current => rows.some(row => row.business_id === current)
        ? current
        : (rows[0]?.business_id || ""));
    } catch (err) {
      setError(err.message || "Shop list load nahi ho saki.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const selectedShop = shops.find(shop => shop.business_id === selectedId) || null;
  useEffect(() => {
    if (!selectedShop) return;
    setManage(current => ({
      ...current,
      planCode: selectedShop.plan_code === "pro" ? "pro" : "basic"
    }));
  }, [selectedId, selectedShop?.plan_code]);
  const summary = getPlatformAdminSummary(shops);
  const filteredShops = filterPlatformAdminShops(shops, shopSearch, shopFilter);

  function updateForm(key, value) {
    setForm(current => ({ ...current, [key]: value }));
  }
  function updateManage(key, value) {
    setManage(current => ({ ...current, [key]: value }));
  }

  async function submitManualRegistration(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const registrationKey = "al-syed-suite:manual-registration:" + requestFingerprint(form);
    if (registrationRequestKey.current !== registrationKey) {
      registrationRequestKey.current = registrationKey;
      registrationRequestId.current = null;
    }
    const requestId = getStableRequestId(registrationKey, registrationRequestId);
    try {
      const result = await registerShopManually({
        ...form,
        requestId
      });
      clearStableRequestId(registrationKey, registrationRequestId);
      registrationRequestKey.current = "";
      setMessage(
        result.invitation_status === "invitation_sent"
          ? "Shop register ho gayi aur owner ko secure password-setup invitation bhej di gayi."
          : "Shop registration recover ho gayi. Pehli invitation dobara bhejne ki zaroorat ho sakti hai."
      );
      setForm({
        shopName: "", ownerName: "", email: "", mobile: "", address: "",
        planCode: "basic", periodDays: "30", paymentMethod: "cash",
        amountReceived: "", paymentReference: "", registrationNotes: ""
      });
      await load();
      if (result.business_id) setSelectedId(result.business_id);
    } catch (err) {
      setError(err.message || "Manual registration complete nahi ho saki. Retry par isi request ko safely resume kiya jayega.");
    } finally {
      setSaving(false);
    }
  }

  async function runShopAction(operation, extra = {}) {
    if (!selectedShop) return;
    const key = selectedShop.business_id + ":" + operation + ":" + requestFingerprint(extra);
    const storageKey = "al-syed-suite:super-admin-action:" + key;
    if (!actionRequestIds.current.has(key)) {
      const ref = { current: null };
      actionRequestIds.current.set(key, getStableRequestId(storageKey, ref));
    }
    setBusyAction(operation);
    setError("");
    setMessage("");
    try {
      const result = await managePlatformShop({
        requestId: actionRequestIds.current.get(key),
        businessId: selectedShop.business_id,
        operation,
        ...extra
      });
      actionRequestIds.current.delete(key);
      try { window.sessionStorage.removeItem(storageKey); } catch { /* storage may be unavailable */ }
      setMessage(result.replayed
        ? "Pehli admin request pehle hi complete ho chuki thi. Wohi result recover kar liya gaya."
        : operation === "resend_invitation"
          ? "Owner ka naya secure password-setup invitation bhej diya gaya."
          : "Shop subscription update aur audit record save ho gaya.");
      await load();
      return true;
    } catch (err) {
      setError(err.message || "Shop management action complete nahi hui. Retry safe rahega.");
      return false;
    } finally {
      setBusyAction("");
    }
  }

  async function renewShop(event) {
    event.preventDefault();
    const succeeded = await runShopAction("renew", {
      planCode: manage.planCode,
      periodDays: manage.periodDays,
      maxDevices: manage.maxDevices,
      amount: manage.amount,
      paymentMethod: manage.paymentMethod,
      paymentReference: manage.paymentReference,
      note: manage.note
    });
    if (succeeded) {
      setManage(current => ({ ...current, amount: "", paymentReference: "", note: "" }));
    }
  }

  async function executePaymentReview(payment, decision, verifiedAmount) {
    const key = "payment-review:" + payment.id;
    setBusyAction(key);
    setError("");
    setMessage("");
    try {
      const result = await reviewPlatformSubscriptionPayment({
        paymentId: payment.id,
        decision,
        verifiedAmount,
        periodDays: manage.periodDays,
        maxDevices: manage.maxDevices,
        adminNote: manage.note || (decision === "approved" ? "Payment verified by Super Admin" : "Payment rejected by Super Admin")
      });
      if (decision === "rejected") {
        setMessage("Online payment request reject kar di gayi.");
      } else if (result.welcome_email_status === "sent" || result.welcome_email_status === "already_sent") {
        setMessage("Payment verify ho gayi, subscription active hai aur owner ko welcome email bhej di gayi.");
      } else if (result.welcome_email_status === "not_configured") {
        setMessage("Payment verify ho gayi aur subscription active hai. Welcome email ke liye Resend email settings abhi configure nahi hain.");
      } else if (result.welcome_email_status === "failed" || result.welcome_email_status === "sent_untracked") {
        setMessage("Payment aur subscription activate ho gaye, lekin welcome email issue hua: " + (result.welcome_email_error || "Email status check karein."));
      } else {
        setMessage("Payment review complete ho gayi aur subscription update ho gaya.");
      }
      await load();
    } catch (err) {
      setError(err.message || "Online payment review complete nahi ho saki.");
    } finally {
      setBusyAction("");
    }
  }

  function reviewPayment(payment, decision) {
    if (decision === "approved" && payment.status === "pending") {
      setError("");
      setApprovalPayment(payment);
      setVerifiedAmountInput("");
      return;
    }
    // An already-approved payment can only reach this path for welcome-email retry.
    // The server ignores the amount for an approved replay and does not re-activate it.
    executePaymentReview(payment, decision, decision === "approved" ? Number(payment.amount) : null);
  }

  async function confirmPaymentApproval(event) {
    event.preventDefault();
    const verifiedAmount = parseVerifiedPaymentAmount(verifiedAmountInput);
    if (verifiedAmount === null) {
      setError("Verified amount valid positive number honi chahiye. Payment abhi pending hai.");
      return;
    }
    const payment = approvalPayment;
    setApprovalPayment(null);
    setVerifiedAmountInput("");
    if (payment) await executePaymentReview(payment, "approved", verifiedAmount);
  }

  const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 };

  return (
    <div style={{ maxWidth: 1250, margin: "0 auto", padding: 20, color: "#0f172a", display: "grid", gap: 18 }}>
      <header>
        <div style={{ color: "#0f766e", fontSize: 11, fontWeight: 850, letterSpacing: 1.2 }}>AL SYED GROUP · PLATFORM CONTROL</div>
        <h2 style={{ margin: "5px 0" }}>Super Admin Dashboard</h2>
        <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>All shops, registrations, offline payments and subscription controls.</p>
      </header>

      {(error || message) && (
        <div role={error ? "alert" : "status"} style={{
          padding: 12, borderRadius: 9,
          background: error ? "#fef2f2" : "#ecfdf5",
          color: error ? "#b91c1c" : "#047857",
          border: "1px solid " + (error ? "#fecaca" : "#a7f3d0")
        }}>{error || message}</div>
      )}

      <section style={grid}>
        {[
          ["Total shops", summary.totalShops],
          ["Manual registrations", summary.manualRegistrations],
          ["Active / trial shops", summary.activeShops],
          ["Approved subscription revenue", money(summary.approvedRevenue)],
          ["Cash received", money(summary.cashReceived)],
          ["Expiring in 7 days", summary.expiringSoon],
          ["Pending online payments", summary.pendingPayments],
          ["Pending owner invitations", summary.pendingInvitations],
          ["Suspended / expired", summary.suspendedShops + summary.expiredShops]
        ].map(([label, value]) => (
          <div key={label} style={panel}>
            <div style={{ color: "#64748b", fontSize: 12 }}>{label}</div>
            <div style={{ fontSize: 24, fontWeight: 850, marginTop: 4, overflowWrap: "anywhere" }}>{value}</div>
          </div>
        ))}
      </section>

      <section style={panel}>
        <h3 style={{ margin: "0 0 5px" }}>Manual Shop Registration</h3>
        <p style={{ margin: "0 0 16px", color: "#64748b", fontSize: 13 }}>
          Cash aur offline payment customers ke liye owner account, shop, subscription aur payment history ek secure workflow mein create hoti hai.
        </p>
        <form onSubmit={submitManualRegistration} style={grid}>
          <Field label="Shop Name">
            <input required minLength={2} maxLength={120} value={form.shopName} onChange={e => updateForm("shopName", e.target.value)} style={field} placeholder="Shop / business name" />
          </Field>
          <Field label="Shop Owner Name">
            <input required minLength={2} maxLength={120} value={form.ownerName} onChange={e => updateForm("ownerName", e.target.value)} style={field} placeholder="Owner full name" />
          </Field>
          <Field label="Email Address">
            <input required type="email" maxLength={254} value={form.email} onChange={e => updateForm("email", e.target.value)} style={field} placeholder="owner@example.com" />
          </Field>
          <Field label="Mobile Number">
            <input required minLength={7} maxLength={30} value={form.mobile} onChange={e => updateForm("mobile", e.target.value)} style={field} placeholder="+92..." />
          </Field>
          <Field label="Shop Address" wide>
            <input required minLength={3} maxLength={500} value={form.address} onChange={e => updateForm("address", e.target.value)} style={field} placeholder="Shop full address" />
          </Field>
          <Field label="Subscription Plan">
            <select value={form.planCode} onChange={e => updateForm("planCode", e.target.value)} style={field}>
              <option value="basic">Basic</option>
              <option value="pro">Pro</option>
            </select>
          </Field>
          <Field label="Subscription Duration (days)">
            <input required type="number" min="1" max="3660" step="1" value={form.periodDays} onChange={e => updateForm("periodDays", e.target.value)} style={field} />
          </Field>
          <Field label="Payment Method">
            <select value={form.paymentMethod} onChange={e => updateForm("paymentMethod", e.target.value)} style={field}>
              <option value="cash">Cash</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option>
              <option value="bank">Bank Transfer</option>
              <option value="other">Other</option>
            </select>
          </Field>
          <Field label="Amount Received (PKR)">
            <input required type="number" min="0.01" max="9999999999.99" step="0.01" value={form.amountReceived} onChange={e => updateForm("amountReceived", e.target.value)} style={field} placeholder="Amount received" />
          </Field>
          <Field label="Payment Reference">
            <input required minLength={4} maxLength={120} value={form.paymentReference} onChange={e => updateForm("paymentReference", e.target.value)} style={field} placeholder="Receipt / transaction reference" />
          </Field>
          <Field label="Registration Notes" wide>
            <textarea maxLength={1000} rows={3} value={form.registrationNotes} onChange={e => updateForm("registrationNotes", e.target.value)} style={{ ...field, resize: "vertical" }} placeholder="Optional registration details" />
          </Field>
          <div style={{ gridColumn: "1 / -1" }}>
            <button type="submit" disabled={saving} style={{ ...primary, opacity: saving ? .65 : 1 }}>
              {saving ? "Registering shop..." : "Register Shop & Send Owner Invitation"}
            </button>
            <div style={{ marginTop: 8, color: "#64748b", fontSize: 11 }}>Owner ko permanent password nahi bheja jayega. Supabase secure invitation link se apna password set karega.</div>
          </div>
        </form>
      </section>

      <section style={panel}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: 0 }}>All Shops</h3>
            <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 12 }}>Registration source, owner, plan and expiry.</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", width: "100%", marginTop: 12 }}>
            <input
              value={shopSearch}
              onChange={event => setShopSearch(event.target.value)}
              style={{ ...field, flex: "1 1 230px", minWidth: 0 }}
              placeholder="Search shop, owner, email or mobile"
              aria-label="Search shops"
            />
            <select value={shopFilter} onChange={event => setShopFilter(event.target.value)} style={{ ...field, flex: "0 1 210px" }} aria-label="Filter shops">
              <option value="all">All shops</option>
              <option value="active">Active / trial</option>
              <option value="expired">Expired</option>
              <option value="suspended">Suspended</option>
              <option value="manual">Manual registrations</option>
              <option value="online">Online registrations</option>
              <option value="pending_invitation">Pending invitations</option>
              <option value="pending_payment">Pending payments</option>
            </select>
          </div>
        </div>

        {loading ? <p>Shop list load ho rahi hai...</p> : shops.length === 0 ? (
          <p style={{ color: "#64748b" }}>Abhi koi shop available nahi.</p>
        ) : filteredShops.length === 0 ? (
          <p style={{ color: "#64748b" }}>Is search ya filter ke mutabiq koi shop nahi mili.</p>
        ) : (
          <div style={{ display: "grid", gap: 9, marginTop: 14 }}>
            {filteredShops.map(shop => (
              <button key={shop.business_id} type="button" onClick={() => {
                setSelectedId(shop.business_id);
                setManage(current => ({ ...current, planCode: shop.plan_code === "pro" ? "pro" : "basic" }));
              }} style={{
                display: "grid", gridTemplateColumns: "minmax(0,2fr) repeat(3,minmax(0,1fr))",
                gap: 10, alignItems: "center", textAlign: "left", padding: 12,
                border: "1px solid " + (selectedId === shop.business_id ? "#0f766e" : "#e2e8f0"),
                background: selectedId === shop.business_id ? "#f0fdfa" : "#fff",
                borderRadius: 10, cursor: "pointer", color: "#0f172a"
              }}>
                <span style={{ minWidth: 0 }}>
                  <strong style={{ display: "block", overflowWrap: "anywhere" }}>{shop.shop_name}</strong>
                  <small style={{ display: "block", color: "#64748b", overflowWrap: "anywhere" }}>{shop.owner_name || "Owner"} · {shop.owner_email}</small>
                </span>
                <span style={{ fontSize: 12 }}>
                  <strong>{shop.registration_source === "manual" ? "Manual" : "Online"}</strong>
                  <small style={{ display: "block", color: "#64748b" }}>Source</small>
                </span>
                <span style={{ fontSize: 12 }}>
                  <strong>{String(shop.plan_code || "—").toUpperCase()}</strong>
                  <small style={{ display: "block", color: "#64748b" }}>Plan</small>
                </span>
                <span style={{ fontSize: 12 }}>
                  <Status value={shop.subscription_status} />
                  <small style={{ display: "block", color: "#64748b", marginTop: 4 }}>Until {date(shop.current_period_ends_at || shop.trial_ends_at)}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {selectedShop && (
        <section style={panel}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h3 style={{ margin: 0 }}>{selectedShop.shop_name}</h3>
              <p style={{ margin: "5px 0", color: "#64748b", fontSize: 13 }}>{selectedShop.owner_name} · {selectedShop.owner_email} · {selectedShop.mobile}</p>
              <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>{selectedShop.address}</p>
            </div>
            <Status value={selectedShop.subscription_status} />
          </div>

          <div style={{ ...grid, marginTop: 16 }}>
            <div><small style={{ color: "#64748b" }}>Registration source</small><div style={{ fontWeight: 800 }}>{selectedShop.registration_source === "manual" ? "Manual" : "Online"}</div></div>
            <div><small style={{ color: "#64748b" }}>Current plan</small><div style={{ fontWeight: 800 }}>{String(selectedShop.plan_code || "—").toUpperCase()}</div></div>
            <div><small style={{ color: "#64748b" }}>Expiry date</small><div style={{ fontWeight: 800 }}>{date(selectedShop.current_period_ends_at || selectedShop.trial_ends_at)}</div></div>
            <div><small style={{ color: "#64748b" }}>Device limit</small><div style={{ fontWeight: 800 }}>{selectedShop.max_devices || 1}</div></div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
            {selectedShop.subscription_status === "suspended" ? (
              <button type="button" disabled={!!busyAction} onClick={() => runShopAction("activate", { note: "Reactivated by Super Admin" })} style={secondary}>{busyAction === "activate" ? "Please wait..." : "Activate Shop"}</button>
            ) : (
              <button type="button" disabled={!!busyAction} onClick={() => runShopAction("suspend", { note: "Suspended by Super Admin" })} style={{ ...secondary, background: "#991b1b" }}>{busyAction === "suspend" ? "Please wait..." : "Suspend Shop"}</button>
            )}
            {selectedShop.registration_source === "manual" && selectedShop.invitation_pending && (
              <button type="button" disabled={!!busyAction} onClick={() => runShopAction("resend_invitation")} style={secondary}>
                {busyAction === "resend_invitation" ? "Sending..." : selectedShop.owner_email_confirmed_at ? "Send Password Setup Link" : "Resend Owner Invitation"}
              </button>
            )}
            <button
              type="button"
              disabled={!!busyAction || !["basic", "pro"].includes(selectedShop.plan_code)}
              title={!["basic", "pro"].includes(selectedShop.plan_code) ? "Paid plan set karne ke liye pehle renewal karein." : ""}
              onClick={() => runShopAction("change_plan", { planCode: manage.planCode, note: "Plan changed by Super Admin" })}
              style={{ ...secondary, opacity: !["basic", "pro"].includes(selectedShop.plan_code) ? .5 : 1 }}
            >{!["basic", "pro"].includes(selectedShop.plan_code) ? "Select Plan During Renewal" : "Change Plan to " + manage.planCode.toUpperCase()}</button>
          </div>

          <form onSubmit={renewShop} style={{ ...grid, marginTop: 18, paddingTop: 16, borderTop: "1px solid #e2e8f0" }}>
            <h4 style={{ gridColumn: "1 / -1", margin: 0 }}>Renew Subscription & Record Offline Payment</h4>
            <Field label="New Plan">
              <select value={manage.planCode} onChange={e => updateManage("planCode", e.target.value)} style={field}>
                <option value="basic">Basic</option><option value="pro">Pro</option>
              </select>
            </Field>
            <Field label="Duration (days)">
              <input required type="number" min="1" max="3660" value={manage.periodDays} onChange={e => updateManage("periodDays", e.target.value)} style={field} />
            </Field>
            <Field label="Device Limit">
              <input required type="number" min="1" max="100" value={manage.maxDevices} onChange={e => updateManage("maxDevices", e.target.value)} style={field} />
            </Field>
            <Field label="Amount Received (PKR)">
              <input required type="number" min="0.01" max="9999999999.99" step="0.01" value={manage.amount} onChange={e => updateManage("amount", e.target.value)} style={field} />
            </Field>
            <Field label="Payment Method">
              <select value={manage.paymentMethod} onChange={e => updateManage("paymentMethod", e.target.value)} style={field}>
                <option value="cash">Cash</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option><option value="bank">Bank Transfer</option><option value="other">Other</option>
              </select>
            </Field>
            <Field label="Payment Reference">
              <input required minLength={4} maxLength={120} value={manage.paymentReference} onChange={e => updateManage("paymentReference", e.target.value)} style={field} />
            </Field>
            <Field label="Admin Note" wide>
              <input maxLength={500} value={manage.note} onChange={e => updateManage("note", e.target.value)} style={field} placeholder="Optional renewal/payment note" />
            </Field>
            <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="submit" disabled={!!busyAction} style={{ ...primary, opacity: busyAction ? .65 : 1 }}>{busyAction === "renew" ? "Renewing..." : "Renew & Save Payment"}</button>
              <button
                type="button"
                disabled={!!busyAction}
                onClick={() => runShopAction("record_payment", {
                  planCode: ["basic", "pro"].includes(selectedShop.plan_code) ? selectedShop.plan_code : manage.planCode,
                  amount: manage.amount,
                  paymentMethod: manage.paymentMethod,
                  paymentReference: manage.paymentReference,
                  note: manage.note
                })}
                style={secondary}
              >{busyAction === "record_payment" ? "Recording..." : "Record Payment Only"}</button>
            </div>
          </form>

          <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid #e2e8f0" }}>
            <h4 style={{ margin: "0 0 10px" }}>Payment History</h4>
            {(selectedShop.payments || []).length === 0 ? <p style={{ color: "#64748b", fontSize: 13 }}>No payment history.</p> : (
              <div style={{ display: "grid", gap: 8 }}>
                {selectedShop.payments.map(payment => (
                  <div key={payment.id} style={{ border: "1px solid #e2e8f0", borderRadius: 9, padding: 11, display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <strong>{money(payment.amount)} · {String(payment.requested_plan).toUpperCase()}</strong>
                      <div style={{ color: "#64748b", fontSize: 12 }}>{methodName(payment.payment_method)} · Ref: {payment.payment_reference}</div>
                      <small style={{ color: "#64748b" }}>{date(payment.created_at)}</small>
                    </div>
                    <div style={{ display: "grid", gap: 8, justifyItems: "end" }}>
                      <Status value={payment.status} />
                      {selectedShop.registration_source === "online" && payment.status === "pending" && (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "end" }}>
                          <button
                            type="button"
                            disabled={!!busyAction}
                            onClick={() => reviewPayment(payment, "approved")}
                            style={{ ...primary, padding: "7px 10px", fontSize: 11 }}
                          >{busyAction === "payment-review:" + payment.id ? "Reviewing..." : "Verify & Activate"}</button>
                          <button
                            type="button"
                            disabled={!!busyAction}
                            onClick={() => reviewPayment(payment, "rejected")}
                            style={{ ...secondary, padding: "7px 10px", fontSize: 11, background: "#991b1b" }}
                          >Reject</button>
                        </div>
                      )}
                      {selectedShop.registration_source === "online" && payment.status === "approved" && (
                        <div style={{ display: "grid", gap: 6, justifyItems: "end" }}>
                          <small style={{ color: payment.activation_email_sent_at ? "#047857" : payment.activation_email_error ? "#b91c1c" : "#64748b", textAlign: "right" }}>
                            {payment.activation_email_sent_at ? "Welcome email sent" : payment.activation_email_error ? "Welcome email needs retry" : "Welcome email not confirmed"}
                          </small>
                          {!payment.activation_email_sent_at && (
                            <button
                              type="button"
                              disabled={!!busyAction}
                              onClick={() => reviewPayment(payment, "approved")}
                              style={{ ...secondary, padding: "7px 10px", fontSize: 11 }}
                            >{busyAction === "payment-review:" + payment.id ? "Sending..." : "Retry Welcome Email"}</button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {selectedShop.registration_notes && <p style={{ marginBottom: 0, color: "#64748b", fontSize: 12 }}>Registration notes: {selectedShop.registration_notes}</p>}
        </section>
      )}
      {approvalPayment && (
        <div
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !busyAction) setApprovalPayment(null);
          }}
          style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,.62)", display: "grid", placeItems: "center", padding: 16 }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-verification-title"
            style={{ ...panel, width: "min(100%, 460px)", boxSizing: "border-box", display: "grid", gap: 14 }}
          >
            <div>
              <div style={{ color: "#0f766e", fontSize: 11, fontWeight: 850, letterSpacing: 1 }}>SECURE PAYMENT REVIEW</div>
              <h3 id="payment-verification-title" style={{ margin: "5px 0" }}>Verify received amount</h3>
              <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>
                {methodName(approvalPayment.payment_method)} · Reference: {approvalPayment.payment_reference}
              </p>
            </div>
            <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 9, padding: 11, color: "#9a3412", fontSize: 13 }}>
              Customer ki submitted amount copy na karein. JazzCash, Easypaisa ya bank record par actual received amount independently verify karein. Amount match na hui to activation reject hogi.
            </div>
            <form onSubmit={confirmPaymentApproval} style={{ display: "grid", gap: 12 }}>
              <label style={{ display: "grid", gap: 6, color: "#334155", fontSize: 12, fontWeight: 750 }}>
                Actual verified amount (PKR)
                <input
                  type="number"
                  min="0.01"
                  max="9999999999.99"
                  step="0.01"
                  required
                  autoFocus
                  value={verifiedAmountInput}
                  onChange={event => setVerifiedAmountInput(event.target.value)}
                  style={field}
                  placeholder="Enter amount confirmed in payment record"
                />
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
                <button type="button" disabled={!!busyAction} onClick={() => setApprovalPayment(null)} style={secondary}>Cancel</button>
                <button type="submit" disabled={!!busyAction} style={primary}>Confirm & Activate</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
