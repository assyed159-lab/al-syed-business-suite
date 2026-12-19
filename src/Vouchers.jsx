import React, { useEffect, useRef, useState } from "react";
import { getBranchData, saveBranchData } from "./storage.js";
import { getLocalDateKey } from "./voucherValidationUtils.js";

const KEY = "vouchers";
const blank = { code: "", type: "percent", value: "", minPurchase: "0", maxUses: "", expiresOn: "", active: true };
const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const field = { width: "100%", boxSizing: "border-box", padding: "10px 11px", border: "1px solid #cbd5e1", borderRadius: 8, marginTop: 5, background: "#fff" };
const button = { border: 0, borderRadius: 8, padding: "9px 13px", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: "pointer" };

export default function Vouchers({ branchId = "", branchIsDefault = false }) {
  const [vouchers, setVouchers] = useState(() => getBranchData(KEY, branchId, [], branchIsDefault));
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState("");
  const [message, setMessage] = useState("");
  const storageScope = `${branchId || "__unassigned__"}:${branchIsDefault ? "default" : "branch"}`;
  const lastLoadedScope = useRef(storageScope);

  useEffect(() => {
    setVouchers(getBranchData(KEY, branchId, [], branchIsDefault));
    setForm(blank);
    setEditingId("");
  }, [branchId, branchIsDefault]);

  useEffect(() => {
    // A branch switch first loads that branch. Skip the effect from the render
    // that still contains the previous branch state, or it can overwrite the
    // newly selected branch with the old branch vouchers.
    if (lastLoadedScope.current !== storageScope) {
      lastLoadedScope.current = storageScope;
      return;
    }
    saveBranchData(KEY, branchId, vouchers);
  }, [vouchers, branchId, branchIsDefault, storageScope]);

  const update = (key, value) => setForm(old => ({ ...old, [key]: value }));
  const reset = () => { setForm(blank); setEditingId(""); };

  const save = event => {
    event.preventDefault();
    const code = form.code.trim().toUpperCase().replace(/\s+/g, "");
    const value = Number(form.value);
    const minPurchase = Number(form.minPurchase || 0);
    const maxUses = form.maxUses === "" ? null : Number(form.maxUses);

    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) {
      setMessage("Voucher code 3–24 characters ka ho; letters, numbers, - aur _ use karein.");
      return;
    }
    if (!["percent", "fixed"].includes(form.type) || !Number.isFinite(value) || value <= 0 || (form.type === "percent" && value > 100)) {
      setMessage(form.type === "percent" ? "Percentage 1 se 100 ke darmiyan honi chahiye." : "Discount type/value valid enter karein.");
      return;
    }
    if (!Number.isFinite(minPurchase) || minPurchase < 0 || (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1))) {
      setMessage("Minimum purchase ya maximum uses ki value check karein.");
      return;
    }
    if (form.expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(form.expiresOn)) {
      setMessage("Expiry date valid nahi hai.");
      return;
    }
    if (form.expiresOn) {
      const [year, month, day] = form.expiresOn.split("-").map(Number);
      const expiry = new Date(Date.UTC(year, month - 1, day));
      if (expiry.getUTCFullYear() !== year || expiry.getUTCMonth() !== month - 1 || expiry.getUTCDate() !== day) {
        setMessage("Expiry date valid nahi hai.");
        return;
      }
    }
    const duplicate = vouchers.find(item => item.code === code && item.id !== editingId);
    if (duplicate) { setMessage("Yeh voucher code pehle se maujood hai."); return; }

    if (editingId) {
      setVouchers(old => old.map(item => item.id === editingId ? {
        ...item, code, type: form.type, value, minPurchase, maxUses, expiresOn: form.expiresOn, active: form.active, updatedAt: new Date().toISOString()
      } : item));
      setMessage("Voucher update ho gaya.");
    } else {
      setVouchers(old => [{
        id: "VCH-" + Date.now(), code, type: form.type, value, minPurchase, maxUses,
        usedCount: 0, expiresOn: form.expiresOn, active: form.active, createdAt: new Date().toISOString()
      }, ...old]);
      setMessage("Voucher create ho gaya.");
    }
    reset();
  };

  const edit = item => {
    setForm({
      code: item.code || "", type: item.type || "percent", value: String(item.value ?? ""),
      minPurchase: String(item.minPurchase ?? 0), maxUses: item.maxUses == null ? "" : String(item.maxUses),
      expiresOn: item.expiresOn || "", active: item.active !== false
    });
    setEditingId(item.id);
    setMessage("");
  };

  const remove = item => {
    if (!window.confirm("Voucher " + item.code + " delete karna hai?")) return;
    setVouchers(old => old.filter(v => v.id !== item.id));
    if (editingId === item.id) reset();
    setMessage("Voucher delete ho gaya.");
  };

  const status = item => {
    if (!item.active) return "Inactive";
    if (item.expiresOn && item.expiresOn < getLocalDateKey()) return "Expired";
    if (item.maxUses != null && Number(item.usedCount || 0) >= Number(item.maxUses)) return "Limit reached";
    return "Active";
  };

  return (
    <div style={{ padding: 20, color: "#1e293b", fontFamily: "Arial,sans-serif" }}>
      <h1 style={{ margin: "0 0 6px", fontSize: 25 }}>Vouchers & Coupons</h1>
      <p style={{ color: "#64748b", marginTop: 0, fontSize: 13 }}>Branch-wise voucher codes create aur manage karein. POS par eligible voucher checkout ke waqt redeem ho sakta hai.</p>
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16, margin: "18px 0" }}>
        <h3 style={{ marginTop: 0 }}>{editingId ? "Edit Voucher" : "Create New Voucher"}</h3>
        <form onSubmit={save}>
          <div className="voucher-form-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
            <label style={{ fontSize: 13, fontWeight: 700 }}>Voucher Code<input required maxLength={24} value={form.code} onChange={e => update("code", e.target.value)} placeholder="e.g. WELCOME10" style={field} /></label>
            <label style={{ fontSize: 13, fontWeight: 700 }}>Discount Type<select value={form.type} onChange={e => update("type", e.target.value)} style={field}><option value="percent">Percentage (%)</option><option value="fixed">Fixed amount (Rs.)</option></select></label>
            <label style={{ fontSize: 13, fontWeight: 700 }}>Discount Value<input required type="number" min="0.01" step="0.01" value={form.value} onChange={e => update("value", e.target.value)} style={field} /></label>
            <label style={{ fontSize: 13, fontWeight: 700 }}>Minimum Purchase (Rs.)<input type="number" min="0" step="0.01" value={form.minPurchase} onChange={e => update("minPurchase", e.target.value)} style={field} /></label>
            <label style={{ fontSize: 13, fontWeight: 700 }}>Maximum Uses (blank = unlimited)<input type="number" min="1" step="1" value={form.maxUses} onChange={e => update("maxUses", e.target.value)} style={field} /></label>
            <label style={{ fontSize: 13, fontWeight: 700 }}>Expiry Date<input type="date" value={form.expiresOn} onChange={e => update("expiresOn", e.target.value)} style={field} /></label>
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "14px 0", fontSize: 13 }}><input type="checkbox" checked={form.active} onChange={e => update("active", e.target.checked)} /> Voucher active</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button type="submit" style={button}>{editingId ? "Save Changes" : "Create Voucher"}</button>{editingId && <button type="button" onClick={reset} style={{ ...button, background: "#e2e8f0", color: "#1e293b" }}>Cancel</button>}</div>
        </form>
        {message && <p role="status" style={{ marginBottom: 0, color: "#0f766e", fontSize: 13 }}>{message}</p>}
      </section>
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
        <h3 style={{ marginTop: 0 }}>Saved Vouchers ({vouchers.length})</h3>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
            <thead><tr>{["Code", "Discount", "Minimum", "Uses", "Expiry", "Status", "Actions"].map(x => <th key={x} style={{ textAlign: "left", padding: 10, background: "#f8fafc", fontSize: 12, borderBottom: "1px solid #e2e8f0" }}>{x}</th>)}</tr></thead>
            <tbody>
              {vouchers.map(item => <tr key={item.id}>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9", fontWeight: 800 }}>{item.code}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{item.type === "percent" ? item.value + "%" : money(item.value)}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{money(item.minPurchase)}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{Number(item.usedCount || 0)} / {item.maxUses == null ? "∞" : item.maxUses}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{item.expiresOn || "No expiry"}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{status(item)}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9", whiteSpace: "nowrap" }}><button onClick={() => edit(item)} style={{ ...button, padding: "7px 9px" }}>Edit</button>{" "}<button onClick={() => remove(item)} style={{ ...button, padding: "7px 9px", background: "#fee2e2", color: "#991b1b" }}>Delete</button></td>
              </tr>)}
              {!vouchers.length && <tr><td colSpan="7" style={{ padding: 16, color: "#64748b" }}>Abhi koi voucher create nahi hua.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
