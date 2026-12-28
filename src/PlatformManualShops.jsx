import React, { useCallback, useEffect, useState } from "react";
import {
  createPlatformManualShop, getPlatformManualShops, setPlatformManualShopLicense
} from "./supabase.js";

const card = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18 };
const field = { width: "100%", boxSizing: "border-box", padding: 10, border: "1px solid #cbd5e1", borderRadius: 8 };
const date = value => value ? new Date(value).toLocaleDateString("en-PK") : "—";

export default function PlatformManualShops() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try { setRows(await getPlatformManualShops()); }
    catch (err) { setError(err.message || "Manual shops load nahi ho sake."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (!window.confirm("Confirm karein: customer se cash payment receive aur verify ho chuki hai? Owner ko secure email invitation bheji jayegi.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await createPlatformManualShop({
        ownerEmail: data.get("owner_email"), ownerName: data.get("owner_name"),
        groupName: data.get("group_name"), businessName: data.get("business_name"),
        planCode: data.get("plan_code"), periodDays: Number(data.get("period_days")),
        maxDevices: Number(data.get("max_devices")), cashReceived: data.get("cash_received") === "on"
      });
      setMessage(`Shop registered. Secure owner invitation sent to ${result.owner_email}. Customer email link se apna password set karega.`);
      form.reset();
      await load();
    } catch (err) { setError(err.message || "Manual shop registration failed."); }
    finally { setBusy(false); }
  }

  async function changeLicense(event, row, status) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (status === "suspended" && !window.confirm("Is shop ka access suspend karna hai?")) return;
    if (status === "active" && !window.confirm("Nayi subscription duration se shop reactivate karni hai?")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await setPlatformManualShopLicense({
        businessId: row.business_id, status,
        periodDays: Number(data.get("period_days")),
        maxDevices: Number(data.get("max_devices"))
      });
      setMessage(status === "active" ? "Shop activate ho gaya." : "Shop suspend ho gaya.");
      await load();
    } catch (err) { setError(err.message || "License update failed."); }
    finally { setBusy(false); }
  }

  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: 22, color: "#0f172a" }}>
      <header style={{ marginBottom: 18 }}>
        <h2 style={{ margin: 0 }}>Manual Shop Registration</h2>
        <p style={{ color: "#64748b", lineHeight: 1.6 }}>
          Cash-by-hand customer ka verified paid shop register karein. Owner ko password ke baghair secure email invitation milegi; woh khud password set karega.
        </p>
      </header>
      {(error || message) && <div role="status" style={{ padding: 12, borderRadius: 9, marginBottom: 16, background: error ? "#fef2f2" : "#ecfdf5", color: error ? "#b91c1c" : "#047857" }}>{error || message}</div>}
      <section style={card}>
        <h3 style={{ marginTop: 0 }}>Register Cash Customer</h3>
        <form onSubmit={create} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 12 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>Owner full name<input name="owner_name" required minLength="2" maxLength="120" style={field} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>Owner email<input name="owner_email" type="email" required maxLength="254" style={field} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>Business group name<input name="group_name" required minLength="2" maxLength="120" style={field} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>Shop name<input name="business_name" required minLength="2" maxLength="120" style={field} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>Paid plan<select name="plan_code" style={field}><option value="basic">Basic</option><option value="pro">Pro</option></select></label>
          <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>Subscription days<input name="period_days" type="number" min="1" max="3660" defaultValue="30" required style={field} /></label>
          <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>Allowed devices<input name="max_devices" type="number" min="1" max="100" defaultValue="1" required style={field} /></label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, gridColumn: "1 / -1", fontSize: 13 }}>
            <input type="checkbox" name="cash_received" required /> Cash payment physically receive aur independently verify ho chuki hai.
          </label>
          <p style={{ gridColumn: "1 / -1", color: "#64748b", fontSize: 12, margin: 0 }}>
            Customer ko password email invitation se khud set karna hoga. Is screen par password collect ya store nahi hota.
          </p>
          <button type="submit" disabled={busy} style={{ gridColumn: "1 / -1", border: 0, borderRadius: 8, padding: 12, background: "#0f172a", color: "#fff", fontWeight: 800 }}>{busy ? "Processing..." : "Register Shop & Send Owner Invite"}</button>
        </form>
      </section>
      <section style={{ ...card, marginTop: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>Registered Cash Shops</h3>
          <button type="button" onClick={load} disabled={loading || busy} style={{ border: 0, borderRadius: 8, padding: "9px 13px", background: "#334155", color: "#fff" }}>Refresh</button>
        </div>
        {loading ? <p>Loading...</p> : rows.length === 0 ? <p style={{ color: "#64748b" }}>Abhi koi manual shop registered nahi.</p> : (
          <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
            {rows.map(row => {
              const shop = Array.isArray(row.businesses) ? row.businesses[0] : row.businesses;
              const subscription = Array.isArray(row.business_subscriptions) ? row.business_subscriptions[0] : row.business_subscriptions;
              const periodEnd = subscription?.current_period_ends_at ? Date.parse(subscription.current_period_ends_at) : NaN;
              const active = subscription?.status === "active" && Number.isFinite(periodEnd) && periodEnd > Date.now();
              const licenseLabel = subscription?.status === "active" ? (active ? "Active" : "Expired / missing expiry") : (subscription?.status || "Unknown");
              return <article key={row.business_id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                <strong>{shop?.name || row.business_id}</strong>
                <p style={{ margin: "6px 0", fontSize: 13 }}>{row.owner_name} · {row.owner_email}</p>
                <p style={{ margin: "6px 0", fontSize: 12, color: "#64748b" }}>
                  {String(subscription?.plan_code || "").toUpperCase()} · {licenseLabel} · Expires: {date(subscription?.current_period_ends_at)} · Devices: {subscription?.max_devices || "—"}
                </p>
                <p style={{ margin: "0 0 10px", fontSize: 11, color: "#94a3b8" }}>Registered: {date(row.created_at)}</p>
                <form onSubmit={event => changeLicense(event, row, "active")} style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: 8 }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 11 }}>New duration (days)<input name="period_days" type="number" min="1" max="3660" defaultValue="30" required style={{ ...field, width: 120 }} /></label>
                  <label style={{ display: "grid", gap: 4, fontSize: 11 }}>Device limit<input name="max_devices" type="number" min="1" max="100" defaultValue={subscription?.max_devices || 1} required style={{ ...field, width: 100 }} /></label>
                  <button type="submit" disabled={busy || active} style={{ border: 0, borderRadius: 8, padding: 10, background: active ? "#94a3b8" : "#047857", color: "#fff" }}>Activate / Renew</button>
                  <button type="button" disabled={busy || !active} onClick={event => changeLicense({ preventDefault(){}, currentTarget: event.currentTarget.form }, row, "suspended")} style={{ border: 0, borderRadius: 8, padding: 10, background: "#b91c1c", color: "#fff" }}>Deactivate</button>
                </form>
              </article>;
            })}
          </div>
        )}
      </section>
    </main>
  );
}
