import React, { useEffect, useRef, useState } from "react";
import {
  approvePlatformSubscriptionPayment,
  createCloudIdempotencyKey,
  getPlatformBusinesses,
  getCurrentUserId,
  getBusinessDeviceLicenses,
  revokeBusinessDeviceLicense,
  inviteBusinessOwner,
  provisionExistingBusinessOwner,
  setPlatformBusinessStatus,
} from "./supabase.js";

const fieldStyle = {
  width: "100%",
  boxSizing: "border-box",
  border: "1px solid var(--border-color, #d8dee8)",
  borderRadius: 10,
  padding: "12px 13px",
  background: "var(--input-bg, #fff)",
  color: "var(--text-primary, #172033)",
  fontSize: 15
};
const labelStyle = {
  display: "grid", gap: 7, color: "var(--text-primary, #172033)", fontWeight: 600
};
const cardStyle = {
  display: "grid", gap: 15, padding: 20, borderRadius: 16,
  border: "1px solid var(--border-color, #e1e6ee)",
  background: "var(--card-bg, #fff)",
  boxShadow: "0 8px 28px rgba(16,24,40,0.06)"
};

function dateLabel(value) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleDateString("en-PK");
}

const PENDING_PLATFORM_PAYMENT_KEY = "alsyed_suite_pending_platform_payment";

function readPendingPlatformPayment() {
  if (typeof window === "undefined") return null;
  try {
    if (!window.sessionStorage) return null;
    const saved = JSON.parse(window.sessionStorage.getItem(PENDING_PLATFORM_PAYMENT_KEY) || "null");
    const adminUserId = getCurrentUserId();
    const payload = saved?.payload;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const valid = saved && uuid.test(String(saved.requestId || ""))
      && typeof adminUserId === "string" && saved.adminUserId === adminUserId
      && payload && uuid.test(String(payload.businessId || ""))
      && ["basic", "pro"].includes(payload.planCode)
      && typeof payload.amountPkr === "number" && Number.isFinite(payload.amountPkr)
      && payload.amountPkr > 0 && Number.isInteger(payload.amountPkr * 100)
      && ["cash", "jazzcash", "easypaisa", "bank_transfer"].includes(payload.paymentMethod)
      && (payload.paymentReference === null || (typeof payload.paymentReference === "string" && payload.paymentReference.length <= 160))
      && (payload.paymentMethod === "cash" || (typeof payload.paymentReference === "string" && payload.paymentReference.trim().length >= 3))
      && Number.isInteger(payload.durationDays) && payload.durationDays >= 1 && payload.durationDays <= 3650;
    if (!valid) {
      window.sessionStorage.removeItem(PENDING_PLATFORM_PAYMENT_KEY);
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

function persistPendingPlatformPayment(snapshot) {
  try {
    window.sessionStorage.setItem(PENDING_PLATFORM_PAYMENT_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

function clearPendingPlatformPayment() {
  try {
    window.sessionStorage.removeItem(PENDING_PLATFORM_PAYMENT_KEY);
  } catch {
    // Keep the UI's in-memory idempotency snapshot even if storage is unavailable.
  }
}

function DeviceManagement({ businessId, deviceLimit, online }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyDevice, setBusyDevice] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const deviceLoadSequence = useRef(0);

  const refresh = async () => {
    const requestId = ++deviceLoadSequence.current;
    if (!businessId || !online) {
      setDevices([]);
      setLoading(false);
      return false;
    }
    setLoading(true);
    setError("");
    try {
      const rows = await getBusinessDeviceLicenses(businessId);
      if (requestId !== deviceLoadSequence.current) return false;
      setDevices(rows);
      return true;
    } catch (err) {
      if (requestId !== deviceLoadSequence.current) return false;
      setError(err?.message || "Device list load nahi ho saki.");
      return false;
    } finally {
      if (requestId === deviceLoadSequence.current) setLoading(false);
    }
  };

  useEffect(() => {
    setDevices([]);
    setError("");
    refresh();
    return () => { deviceLoadSequence.current += 1; };
  }, [businessId, online]);

  const revoke = async device => {
    if (!device?.device_id || busyDevice) return;
    setBusyDevice(device.device_id);
    setError("");
    setNotice("");
    try {
      await revokeBusinessDeviceLicense({ businessId, deviceId: device.device_id });
      setNotice("Device access revoke kar di gayi.");
      await refresh();
    } catch (err) {
      setError(err?.message || "Device revoke nahi ho saka.");
    } finally {
      setBusyDevice("");
    }
  };

  const activeCount = devices.filter(device => device.is_active && !device.session?.revoked_at).length;

  return (
    <section style={{ ...cardStyle, marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0, color: "var(--text-primary, #172033)" }}>Device licensing</h3>
          <p style={{ margin: "5px 0 0", color: "var(--text-muted, #667085)", fontSize: 12 }}>
            Active devices: {activeCount} / {Number(deviceLimit) || 1}. Revoking a device blocks its next cloud write.
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={!online || loading} style={{
          border: "1px solid var(--border-color, #d8dee8)", borderRadius: 9,
          padding: "8px 11px", background: "transparent", color: "var(--text-primary, #172033)",
          cursor: loading ? "wait" : "pointer"
        }}>{loading ? "Loading…" : "Refresh devices"}</button>
      </div>
      {error ? <p role="alert" style={{ margin: 0, color: "#b42318" }}>{error}</p> : null}
      {notice ? <p role="status" style={{ margin: 0, color: "#067647" }}>{notice}</p> : null}
      {!loading && !devices.length ? <p style={{ margin: 0, color: "var(--text-muted, #667085)" }}>No device registrations yet.</p> : null}
      {devices.map(device => {
        const active = device.is_active && !device.session?.revoked_at;
        return (
          <div key={device.device_id} style={{
            display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12,
            flexWrap: "wrap", padding: "12px 0", borderTop: "1px solid var(--border-color, #e1e6ee)"
          }}>
            <div style={{ minWidth: 0 }}>
              <strong style={{ color: "var(--text-primary, #172033)" }}>{device.device_name || "Web browser"}</strong>
              <div style={{ color: "var(--text-muted, #667085)", fontSize: 11, overflowWrap: "anywhere" }}>
                {device.device_id} · Last active: {dateLabel(device.session?.last_seen_at || device.last_seen_at)}
              </div>
              <div style={{ color: active ? "#067647" : "#b42318", fontSize: 12 }}>
                {active ? "Active" : "Revoked / inactive"}
              </div>
            </div>
            {active ? (
              <button type="button" onClick={() => revoke(device)} disabled={!online || Boolean(busyDevice)} style={{
                border: "1px solid #fda29b", borderRadius: 8, padding: "8px 10px",
                background: "transparent", color: "#b42318", cursor: "pointer"
              }}>{busyDevice === device.device_id ? "Revoking…" : "Revoke device"}</button>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

export default function PlatformAdmin({ online = true }) {
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [inviteSuccess, setInviteSuccess] = useState("");
  const [existingOwnerEmail, setExistingOwnerEmail] = useState("");
  const [existingOwnerName, setExistingOwnerName] = useState("");
  const [existingOwnerBusinessName, setExistingOwnerBusinessName] = useState("");
  const [existingOwnerRequestId, setExistingOwnerRequestId] = useState("");
  const [existingOwnerBusy, setExistingOwnerBusy] = useState(false);
  const [existingOwnerError, setExistingOwnerError] = useState("");
  const [existingOwnerSuccess, setExistingOwnerSuccess] = useState("");

  const [restoredPayment] = useState(readPendingPlatformPayment);
  const [businesses, setBusinesses] = useState([]);
  const [businessLoading, setBusinessLoading] = useState(false);
  const [businessError, setBusinessError] = useState("");
  const [selectedBusinessId, setSelectedBusinessId] = useState(restoredPayment?.payload?.businessId || "");
  const [planCode, setPlanCode] = useState(restoredPayment?.payload?.planCode || "basic");
  const [amountPkr, setAmountPkr] = useState(restoredPayment ? String(restoredPayment.payload.amountPkr) : "");
  const [paymentMethod, setPaymentMethod] = useState(restoredPayment?.payload?.paymentMethod || "cash");
  const [paymentReference, setPaymentReference] = useState(restoredPayment?.payload?.paymentReference || "");
  const [durationDays, setDurationDays] = useState(restoredPayment ? String(restoredPayment.payload.durationDays) : "30");
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState(restoredPayment ? "Pichli payment approval ka result confirm nahi hua. Neeche wahi request safely retry kar sakte hain." : "");
  const [paymentSuccess, setPaymentSuccess] = useState("");
  const [paymentRequestId, setPaymentRequestId] = useState(restoredPayment?.requestId || "");
  const [paymentRequestPayload, setPaymentRequestPayload] = useState(restoredPayment?.payload || null);
  const [paymentConfirmed, setPaymentConfirmed] = useState(Boolean(restoredPayment));
  const [shopStatusBusy, setShopStatusBusy] = useState(false);
  const [shopStatusError, setShopStatusError] = useState("");
  const [shopStatusNotice, setShopStatusNotice] = useState("");
  const businessLoadSequence = useRef(0);

  async function refreshBusinesses() {
    const requestId = ++businessLoadSequence.current;
    if (!online) return false;
    setBusinessLoading(true);
    setBusinessError("");
    try {
      const rows = await getPlatformBusinesses();
      if (requestId !== businessLoadSequence.current) return false;
      setBusinesses(rows);
      setSelectedBusinessId(current => paymentRequestId
        ? (current || paymentRequestPayload?.businessId || "")
        : (rows.some(row => row.id === current) ? current : (rows[0]?.id || "")));
      return true;
    } catch (error) {
      if (requestId !== businessLoadSequence.current) return false;
      setBusinessError(error?.message || "Shop directory load nahi ho saki.");
      return false;
    } finally {
      if (requestId === businessLoadSequence.current) setBusinessLoading(false);
    }
  }

  useEffect(() => {
    refreshBusinesses();
    return () => { businessLoadSequence.current += 1; };
  }, [online]);

  async function handleInvite(event) {
    event.preventDefault();
    setInviteError("");
    setInviteSuccess("");
    if (!online) {
      setInviteError("Owner invitation ke liye internet connection zaroori hai.");
      return;
    }
    setInviteBusy(true);
    try {
      const result = await inviteBusinessOwner({ ownerName, businessName, email });
      setInviteSuccess(result?.message || "Owner invitation bhej di gayi hai.");
      setOwnerName("");
      setBusinessName("");
      setEmail("");
    } catch (error) {
      setInviteError(error?.message || "Owner invitation nahi bheji ja saki.");
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleExistingOwnerProvision(event) {
    event.preventDefault();
    setExistingOwnerError("");
    setExistingOwnerSuccess("");
    if (!online) {
      setExistingOwnerError("Shop registration ke liye internet connection zaroori hai.");
      return;
    }
    setExistingOwnerBusy(true);
    try {
      const requestId = existingOwnerRequestId || createCloudIdempotencyKey();
      setExistingOwnerRequestId(requestId);
      const result = await provisionExistingBusinessOwner({
        requestId,
        email: existingOwnerEmail,
        ownerName: existingOwnerName,
        businessName: existingOwnerBusinessName,
      });
      setExistingOwnerSuccess(result?.message || "Existing owner ke liye shop register ho gayi.");
      setExistingOwnerRequestId("");
      setExistingOwnerEmail("");
      setExistingOwnerName("");
      setExistingOwnerBusinessName("");
      await refreshBusinesses();
      if (result?.businessId) setSelectedBusinessId(result.businessId);
    } catch (error) {
      // Keep the same request ID after an uncertain response so a retry cannot create a duplicate shop.
      setExistingOwnerError(error?.message || "Existing owner ki shop register nahi ho saki.");
    } finally {
      setExistingOwnerBusy(false);
    }
  }

  async function handleShopStatusChange(action) {
    const selected = businesses.find(item => item.id === selectedBusinessId);
    if (!selected || shopStatusBusy || !online) return;
    const confirmed = window.confirm(
      action === "suspend"
        ? `Kya aap ${selected.name} ko suspend karna chahte hain? Is shop ki operational writes band ho jayengi.`
        : `Kya aap ${selected.name} ko reactivate karna chahte hain? Sirf remaining valid trial/paid period restore hoga; expired plan ko free access nahi milega.`
    );
    if (!confirmed) return;
    setShopStatusBusy(true);
    setShopStatusError("");
    setShopStatusNotice("");
    try {
      const result = await setPlatformBusinessStatus({ businessId: selectedBusinessId, action });
      setShopStatusNotice(action === "suspend" ? "Shop suspend ho gayi hai." : `Shop status update ho gaya: ${result?.result?.status || "updated"}.`);
      await refreshBusinesses();
    } catch (error) {
      setShopStatusError(error?.message || "Shop status update nahi ho saka.");
    } finally {
      setShopStatusBusy(false);
    }
  }

  async function handlePaymentApproval(event) {
    event.preventDefault();
    setPaymentError("");
    setPaymentSuccess("");
    if (!online) {
      setPaymentError("Payment approval ke liye internet connection zaroori hai.");
      return;
    }
    if (!selectedBusinessId) {
      setPaymentError("Pehle shop select karein.");
      return;
    }
    if (!paymentConfirmed && !paymentRequestId) {
      setPaymentError("Payment receive aur verify hone ki confirmation zaroori hai.");
      return;
    }
    setPaymentBusy(true);
    try {
      const requestId = paymentRequestId || createCloudIdempotencyKey();
      const requestPayload = paymentRequestPayload || {
        businessId: selectedBusinessId,
        planCode,
        amountPkr: Number(amountPkr),
        paymentMethod,
        paymentReference: paymentReference.trim() || null,
        durationDays: Number(durationDays),
      };
      const adminUserId = getCurrentSession()?.user?.id;
      if (!adminUserId) throw new Error("Trusted admin session verify nahi ho saki.");
      if (!paymentRequestId && !persistPendingPlatformPayment({ requestId, adminUserId, payload: requestPayload })) {
        throw new Error("Safe retry ke liye browser session storage available nahi. Storage allow karke dobara try karein.");
      }
      setPaymentRequestId(requestId);
      setPaymentRequestPayload(requestPayload);
      const result = await approvePlatformSubscriptionPayment({ requestId, ...requestPayload });
      const expiry = result?.subscription?.current_period_ends_at;
      setPaymentSuccess(
        result?.subscription?.status === "suspended"
          ? `Payment recorded. Reference ID: ${result.paymentId || "saved"} · Paid until: ${dateLabel(expiry)}. Shop remains suspended; use the separate Reactivate control after review.`
          : `Payment approved. Reference ID: ${result.paymentId || "saved"} · Active until: ${dateLabel(expiry)}`
      );
      clearPendingPlatformPayment();
      setPaymentRequestId("");
      setPaymentRequestPayload(null);
      setPaymentConfirmed(false);
      await refreshBusinesses();
    } catch (error) {
      // Keep the same request ID after uncertain failures so retry cannot double-extend a subscription.
      setPaymentError(error?.message || "Payment approval nahi ho saki. Same request ko safely retry kar sakte hain.");
    } finally {
      setPaymentBusy(false);
    }
  }

  return (
    <section style={{ maxWidth: 860, margin: "0 auto", padding: "8px 4px 28px", display: "grid", gap: 22 }}>
      <div>
        <span style={{ color: "var(--text-muted, #667085)", fontSize: 12, fontWeight: 700, letterSpacing: 1.1 }}>
          AL SYED GROUP · PLATFORM CONTROL
        </span>
        <h1 style={{ margin: "7px 0", color: "var(--text-primary, #172033)" }}>Super Admin</h1>
        <p style={{ margin: 0, color: "var(--text-muted, #667085)", lineHeight: 1.6 }}>
          Shop owners ko invite karein aur verified cash/digital payments ke baad subscription activate ya renew karein.
        </p>
      </div>

      <form onSubmit={handleInvite} style={cardStyle}>
        <div>
          <h2 style={{ margin: 0, color: "var(--text-primary, #172033)" }}>New shop owner invitation</h2>
          <p style={{ margin: "6px 0 0", color: "var(--text-muted, #667085)", lineHeight: 1.5, fontSize: 13 }}>
            Naye customer ko email invitation bhejein; owner email confirm karega aur server 14-day trial banayega. Agar customer ka account pehle se hai, neeche existing-owner registration use karein.
          </p>
        </div>
        <label style={labelStyle}>
          Owner ka naam
          <input required minLength={2} maxLength={120} autoComplete="name"
            value={ownerName} onChange={event => setOwnerName(event.target.value)}
            placeholder="Owner full name" style={fieldStyle} />
        </label>
        <label style={labelStyle}>
          Shop / business ka naam
          <input required minLength={2} maxLength={120}
            value={businessName} onChange={event => setBusinessName(event.target.value)}
            placeholder="Business name" style={fieldStyle} />
        </label>
        <label style={labelStyle}>
          Owner email
          <input required type="email" maxLength={254} autoComplete="email"
            value={email} onChange={event => setEmail(event.target.value)}
            placeholder="owner@example.com" style={fieldStyle} />
        </label>
        {inviteError ? <p role="alert" style={{ margin: 0, color: "#b42318" }}>{inviteError}</p> : null}
        {inviteSuccess ? <p role="status" style={{ margin: 0, color: "#067647" }}>{inviteSuccess}</p> : null}
        <button type="submit" disabled={inviteBusy || !online} style={{
          border: 0, borderRadius: 10, padding: "13px 16px",
          background: inviteBusy || !online ? "#98a2b3" : "var(--primary-color, #155eef)",
          color: "#fff", fontWeight: 700, fontSize: 15, cursor: inviteBusy || !online ? "not-allowed" : "pointer"
        }}>
          {inviteBusy ? "Invitation bheji ja rahi hai…" : "Send Owner Invitation"}
        </button>
      </form>

      <form onSubmit={handleExistingOwnerProvision} style={cardStyle}>
        <div>
          <h2 style={{ margin: 0, color: "var(--text-primary, #172033)" }}>Register shop for an existing owner</h2>
          <p style={{ margin: "6px 0 0", color: "var(--text-muted, #667085)", lineHeight: 1.5, fontSize: 13 }}>
            Cash customer ka pehle se confirmed Al Syed account ho to usi login ke saath nayi shop attach karein. Is route par free trial dobara nahi milega; neeche verified payment record karke shop activate karein.
          </p>
        </div>
        <label style={labelStyle}>
          Existing owner email (verified account)
          <input required type="email" maxLength={254} autoComplete="email"
            value={existingOwnerEmail} onChange={event => setExistingOwnerEmail(event.target.value)}
            placeholder="registered.owner@example.com" style={fieldStyle} />
        </label>
        <label style={labelStyle}>
          Owner ka naam
          <input required minLength={2} maxLength={120}
            value={existingOwnerName} onChange={event => setExistingOwnerName(event.target.value)}
            placeholder="Owner full name" style={fieldStyle} />
        </label>
        <label style={labelStyle}>
          New shop / business name
          <input required minLength={2} maxLength={120}
            value={existingOwnerBusinessName} onChange={event => setExistingOwnerBusinessName(event.target.value)}
            placeholder="Customer shop name" style={fieldStyle} />
        </label>
        {existingOwnerError ? <p role="alert" style={{ margin: 0, color: "#b42318" }}>{existingOwnerError}</p> : null}
        {existingOwnerSuccess ? <p role="status" style={{ margin: 0, color: "#067647" }}>{existingOwnerSuccess}</p> : null}
        <button type="submit" disabled={existingOwnerBusy || !online} style={{
          border: 0, borderRadius: 10, padding: "13px 16px",
          background: existingOwnerBusy || !online ? "#98a2b3" : "var(--primary-color, #155eef)",
          color: "#fff", fontWeight: 700, fontSize: 15,
          cursor: existingOwnerBusy || !online ? "not-allowed" : "pointer"
        }}>
          {existingOwnerBusy ? "Shop register ho rahi hai…" : "Register Existing Owner Shop"}
        </button>
      </form>

      <form onSubmit={handlePaymentApproval} style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: 0, color: "var(--text-primary, #172033)" }}>Manual payment approval</h2>
            <p style={{ margin: "6px 0 0", color: "var(--text-muted, #667085)", lineHeight: 1.5, fontSize: 13 }}>
              Cash, JazzCash, Easypaisa ya bank payment record karein. Renewal current paid expiry ke baad add hogi.
            </p>
          </div>
          <button type="button" onClick={refreshBusinesses} disabled={!online || businessLoading} style={{
            border: "1px solid var(--border-color, #d8dee8)", borderRadius: 9,
            padding: "9px 12px", background: "transparent", color: "var(--text-primary, #172033)",
            cursor: businessLoading ? "wait" : "pointer"
          }}>{businessLoading ? "Loading…" : "Refresh shops"}</button>
        </div>

        {businessError ? <p role="alert" style={{ margin: 0, color: "#b42318" }}>{businessError}</p> : null}
        <label style={labelStyle}>
          Shop
          <select required value={selectedBusinessId} onChange={event => setSelectedBusinessId(event.target.value)} disabled={Boolean(paymentRequestId) || paymentBusy} style={fieldStyle}>
            <option value="">Select shop</option>
            {businesses.map(business => (
              <option key={business.id} value={business.id}>
                {business.name} · {business.subscription?.status || "No subscription"}
              </option>
            ))}
          </select>
        </label>
        {selectedBusinessId ? (() => {
          const selected = businesses.find(item => item.id === selectedBusinessId);
          return selected ? (
            <p style={{ margin: "-6px 0 0", color: "var(--text-muted, #667085)", fontSize: 12 }}>
              Current status: {selected.subscription?.status || "No subscription record"} · Paid expiry: {dateLabel(selected.subscription?.current_period_ends_at)}
            </p>
          ) : null;
        })() : null}

        {selectedBusinessId ? (() => {
          const selected = businesses.find(item => item.id === selectedBusinessId);
          if (!selected) return null;
          const status = selected.subscription?.status || "missing";
          const canSuspend = !["suspended", "cancelled", "missing"].includes(status);
          return (
            <section style={{ ...cardStyle, padding: 15 }}>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {canSuspend ? (
                  <button type="button" onClick={() => handleShopStatusChange("suspend")} disabled={!online || shopStatusBusy}
                    style={{ border: "1px solid #fda29b", borderRadius: 9, padding: "9px 12px", color: "#b42318", background: "transparent" }}>
                    {shopStatusBusy ? "Updating…" : "Suspend shop"}
                  </button>
                ) : null}
                {status === "suspended" ? (
                  <button type="button" onClick={() => handleShopStatusChange("reactivate")} disabled={!online || shopStatusBusy}
                    style={{ border: 0, borderRadius: 9, padding: "9px 12px", color: "#fff", background: "var(--primary-color, #155eef)" }}>
                    {shopStatusBusy ? "Updating…" : "Reactivate shop"}
                  </button>
                ) : null}
              </div>
              {shopStatusError ? <p role="alert" style={{ margin: 0, color: "#b42318" }}>{shopStatusError}</p> : null}
              {shopStatusNotice ? <p role="status" style={{ margin: 0, color: "#067647" }}>{shopStatusNotice}</p> : null}
            </section>
          );
        })() : null}

        {selectedBusinessId ? (() => {
          const selected = businesses.find(item => item.id === selectedBusinessId);
          return selected ? (
            <DeviceManagement
              key={selectedBusinessId}
              businessId={selectedBusinessId}
              deviceLimit={selected.subscription?.max_devices}
              online={online}
            />
          ) : null;
        })() : null}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 14 }}>
          <label style={labelStyle}>
            Plan
            <select value={planCode} onChange={event => setPlanCode(event.target.value)} disabled={Boolean(paymentRequestId) || paymentBusy} style={fieldStyle}>
              <option value="basic">Basic</option>
              <option value="pro">Pro</option>
            </select>
          </label>
          <label style={labelStyle}>
            Amount (PKR)
            <input required type="number" min="0.01" max="100000000" step="0.01"
              value={amountPkr} onChange={event => setAmountPkr(event.target.value)}
              disabled={Boolean(paymentRequestId) || paymentBusy} placeholder="e.g. 2500" style={fieldStyle} />
          </label>
          <label style={labelStyle}>
            Payment method
            <select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)} disabled={Boolean(paymentRequestId) || paymentBusy} style={fieldStyle}>
              <option value="cash">Cash by hand</option>
              <option value="jazzcash">JazzCash</option>
              <option value="easypaisa">Easypaisa</option>
              <option value="bank_transfer">Bank transfer</option>
            </select>
          </label>
          <label style={labelStyle}>
            Duration (days)
            <input required type="number" min="1" max="3650" step="1"
              value={durationDays} onChange={event => setDurationDays(event.target.value)}
              disabled={Boolean(paymentRequestId) || paymentBusy} style={fieldStyle} />
          </label>
        </div>
        {paymentMethod !== "cash" ? (
          <label style={labelStyle}>
            Payment reference
            <input required minLength={3} maxLength={160} value={paymentReference}
              onChange={event => setPaymentReference(event.target.value)}
              disabled={Boolean(paymentRequestId) || paymentBusy} placeholder="Transaction / bank reference" style={fieldStyle} />
          </label>
        ) : (
          <label style={labelStyle}>
            Cash receipt reference (optional)
            <input maxLength={160} value={paymentReference}
              onChange={event => setPaymentReference(event.target.value)}
              disabled={Boolean(paymentRequestId) || paymentBusy} placeholder="Receipt number, if available" style={fieldStyle} />
          </label>
        )}
        {paymentError ? <p role="alert" style={{ margin: 0, color: "#b42318" }}>{paymentError}</p> : null}
        {paymentSuccess ? <p role="status" style={{ margin: 0, color: "#067647" }}>{paymentSuccess}</p> : null}
        <label style={{ display: "flex", alignItems: "flex-start", gap: 9, color: "var(--text-primary, #172033)", lineHeight: 1.5 }}>
          <input type="checkbox" checked={paymentConfirmed || Boolean(paymentRequestId)} disabled={Boolean(paymentRequestId) || paymentBusy} onChange={event => setPaymentConfirmed(event.target.checked)} />
          Main tasdeeq karta/karti hoon ke payment waqai receive aur verify ho chuki hai.
        </label>
        <button type="submit" disabled={paymentBusy || !online || !selectedBusinessId || !businesses.length} style={{
          border: 0, borderRadius: 10, padding: "13px 16px",
          background: paymentBusy || !online || !selectedBusinessId ? "#98a2b3" : "var(--primary-color, #155eef)",
          color: "#fff", fontWeight: 700, fontSize: 15,
          cursor: paymentBusy || !online || !selectedBusinessId ? "not-allowed" : "pointer"
        }}>
          {paymentBusy ? "Payment record ho rahi hai…" : paymentRequestId ? "Retry Same Payment Approval" : "Approve Payment & Activate"}
        </button>
      </form>

      <div style={{ padding: 15, borderRadius: 12, background: "var(--surface-muted, #f5f7fa)", color: "var(--text-muted, #667085)", lineHeight: 1.6, fontSize: 13 }}>
        <strong>Security:</strong> Yeh screen sirf trusted platform-admin session ke liye hai. Har approval server-side audit hoti hai aur repeated request double renewal nahi karti. Automatic expiry enforcement, refunds aur digital payment reconciliation abhi alag development gates hain.
      </div>
    </section>
  );
}
