import React, { useEffect, useState } from "react";
import { hasModulePermission } from "./permissionUtils.js";
import { getCloudBranchVouchers, saveCloudVoucher, deleteCloudVoucher } from "./supabase.js";
import { getLocalDateKey, isVoucherUnusedForDeletion } from "./voucherValidationUtils.js";

const blank = { code: "", type: "percent", value: "", minPurchase: "0", maxUses: "", expiresOn: "", active: true };
const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const field = { width: "100%", boxSizing: "border-box", padding: "10px 11px", border: "1px solid #cbd5e1", borderRadius: 8, marginTop: 5, background: "#fff" };
const button = { border: 0, borderRadius: 8, padding: "9px 13px", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: "pointer" };

export default function Vouchers({ branchId = "", branchIsDefault = false, permissions = null, isAdmin = false }) {
  const canCreateVoucher = isAdmin || hasModulePermission(permissions, "vouchers", "create");
  const canEditVoucher = isAdmin || hasModulePermission(permissions, "vouchers", "edit");
  const canDeleteVoucher = isAdmin || hasModulePermission(permissions, "vouchers", "delete");
  const [vouchers, setVouchers] = useState([]);
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setVouchers([]);
    setForm(blank);
    setEditingId("");
    setCloudStatus("loading");
    (async () => {
      try {
        const rows = await getCloudBranchVouchers(branchId);
        if (!active) return;
        setVouchers(rows);
        setCloudStatus("ready");
      } catch (error) {
        if (!active) return;
        setCloudStatus("error");
        setMessage(error?.message || "Cloud vouchers load nahi ho sake.");
      }
    })();
    return () => { active = false; };
  }, [branchId, branchIsDefault]);

  const update = (key, value) => setForm(old => ({ ...old, [key]: value }));
  const reset = () => { setForm(blank); setEditingId(""); };

  const save = async event => {
    event.preventDefault();
    if (editingId ? !canEditVoucher : !canCreateVoucher) return;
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
    if (cloudStatus !== "ready") {
      setMessage("Cloud connection ready nahi. Voucher local storage mein save nahi hoga.");
      return;
    }
    try {
      await saveCloudVoucher({
        branchId, id: editingId || null, code, type: form.type, value,
        minPurchase, maxUses, expiresOn: form.expiresOn, active: form.active
      });
      const latest = await getCloudBranchVouchers(branchId);
      setVouchers(latest);
      setMessage(editingId ? "Voucher cloud mein update ho gaya." : "Voucher cloud mein create ho gaya.");
      reset();
    } catch (error) {
      setMessage(error?.message || "Voucher cloud mein save nahi ho saka.");
    }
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

  const remove = async item => {
    if (!canDeleteVoucher) return;
    if (!window.confirm("Voucher " + item.code + " delete karna hai?")) return;
    try {
      await deleteCloudVoucher({ branchId, id: item.id });
      setVouchers(await getCloudBranchVouchers(branchId));
      if (editingId === item.id) reset();
      setMessage("Voucher cloud se delete ho gaya.");
    } catch (error) {
      setMessage(error?.message || "Voucher delete nahi ho saka.");
    }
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
      <div role="status" style={{ padding: 10, borderRadius: 8, background: cloudStatus === "ready" ? "#ecfdf5" : "#fff7ed", color: cloudStatus === "ready" ? "#065f46" : "#9a3412", fontSize: 13 }}>
        {cloudStatus === "ready" ? "Cloud voucher management connected • POS redemptions are server-validated." : cloudStatus === "loading" ? "Cloud vouchers loading..." : "Cloud voucher connection unavailable. Local voucher saving is disabled."}
      </div>
      {(canCreateVoucher || canEditVoucher) && <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16, margin: "18px 0" }}>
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
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{(editingId ? canEditVoucher : canCreateVoucher) && <button type="submit" disabled={cloudStatus !== "ready"} style={{ ...button, opacity: cloudStatus === "ready" ? 1 : .5 }}>{editingId ? "Save Changes" : "Create Voucher"}</button>}{editingId && <button type="button" onClick={reset} style={{ ...button, background: "#e2e8f0", color: "#1e293b" }}>Cancel</button>}</div>
        </form>
        {message && <p role="status" style={{ marginBottom: 0, color: "#0f766e", fontSize: 13 }}>{message}</p>}
      </section>}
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
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9", whiteSpace: "nowrap" }}>{canEditVoucher && <button onClick={() => edit(item)} style={{ ...button, padding: "7px 9px" }}>Edit</button>}{canEditVoucher && canDeleteVoucher ? " " : ""}{canDeleteVoucher && <><button disabled={!isVoucherUnusedForDeletion(item)} title={isVoucherUnusedForDeletion(item) ? "Delete unused voucher" : "Redeemed vouchers must be deactivated, not deleted."} onClick={() => remove(item)} style={{ ...button, padding: "7px 9px", background: "#fee2e2", color: "#991b1b", opacity: isVoucherUnusedForDeletion(item) ? 1 : .45, cursor: isVoucherUnusedForDeletion(item) ? "pointer" : "not-allowed" }}>Delete</button>{!isVoucherUnusedForDeletion(item) && <small style={{ display: "block", marginTop: 4, color: "#64748b" }}>Redeemed — deactivate instead</small>}</>}</td>
              </tr>)}
              {!vouchers.length && <tr><td colSpan="7" style={{ padding: 16, color: "#64748b" }}>Abhi koi voucher create nahi hua.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
