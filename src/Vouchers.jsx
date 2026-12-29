import React, { useEffect, useState } from "react";
import { getCloudBranchVouchers, saveCloudVoucher, deleteCloudVoucher } from "./supabase.js";
import { getPakistanBusinessDateKey } from "./voucherValidationUtils.js";

const blank = { code: "", type: "percent", value: "", minPurchase: "0", maxUses: "", expiresOn: "", active: true };
const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const field = { width: "100%", boxSizing: "border-box", padding: "10px 11px", border: "1px solid #cbd5e1", borderRadius: 8, marginTop: 5, background: "#fff" };
const button = { border: 0, borderRadius: 8, padding: "9px 13px", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: "pointer" };

export default function Vouchers({ branchId = "", branchIsDefault = false, canView = false, canCreate = false, canEdit = false, canDelete = false }) {
  const [vouchers, setVouchers] = useState([]);
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState("");
  const [message, setMessage] = useState("");
  const [voucherSearch, setVoucherSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  useEffect(() => {
    let active = true;
    setVouchers([]);
    setForm(blank);
    setEditingId("");
    if (!canView) {
      setCloudStatus("denied");
      setMessage("Is branch par Vouchers view permission nahi hai.");
      return () => { active = false; };
    }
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
  }, [branchId, branchIsDefault, canView]);

  const update = (key, value) => setForm(old => ({ ...old, [key]: value }));
  const reset = () => { setForm(blank); setEditingId(""); };

  const save = async event => {
    event.preventDefault();
    if (editingId ? !canEdit : !canCreate) {
      setMessage(editingId ? "Voucher edit permission nahi hai." : "Voucher create permission nahi hai.");
      return;
    }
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
    if (!canEdit) return;
    setForm({
      code: item.code || "", type: item.type || "percent", value: String(item.value ?? ""),
      minPurchase: String(item.minPurchase ?? 0), maxUses: item.maxUses == null ? "" : String(item.maxUses),
      expiresOn: item.expiresOn || "", active: item.active !== false
    });
    setEditingId(item.id);
    setMessage("");
  };

  const remove = async item => {
    if (!canDelete) return;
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
    if (item.expiresOn && item.expiresOn < getPakistanBusinessDateKey()) return "Expired";
    if (item.maxUses != null && Number(item.usedCount || 0) >= Number(item.maxUses)) return "Limit reached";
    return "Active";
  };

  const visibleVouchers = vouchers.filter(item => {
    const query = voucherSearch.trim().toLowerCase();
    const matchesSearch = !query || String(item.code || "").toLowerCase().includes(query);
    const currentStatus = status(item);
    return matchesSearch && (statusFilter === "All" || currentStatus === statusFilter);
  }).slice().sort((a, b) => String(a.code || "").localeCompare(String(b.code || "")));

  return (
    <div style={{ padding: 20, color: "#1e293b", fontFamily: "Arial,sans-serif" }}>
      <h1 style={{ margin: "0 0 6px", fontSize: 25 }}>Vouchers & Coupons</h1>
      <p style={{ color: "#64748b", marginTop: 0, fontSize: 13 }}>Branch-wise voucher codes create aur manage karein. POS par eligible voucher checkout ke waqt redeem ho sakta hai.</p>
      <div role="status" style={{ padding: 10, borderRadius: 8, background: cloudStatus === "ready" ? "#ecfdf5" : "#fff7ed", color: cloudStatus === "ready" ? "#065f46" : "#9a3412", fontSize: 13 }}>
        {cloudStatus === "ready" ? "Cloud voucher access connected • POS redemptions are server-validated." : cloudStatus === "loading" ? "Cloud vouchers loading..." : cloudStatus === "denied" ? "Voucher view permission is required for this branch." : "Cloud voucher connection unavailable. Local voucher saving is disabled."}
      </div>
      {(canCreate || (editingId && canEdit)) && <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16, margin: "18px 0" }}>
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
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button type="submit" disabled={cloudStatus !== "ready" || (editingId ? !canEdit : !canCreate)} style={{ ...button, opacity: cloudStatus === "ready" ? 1 : .5 }}>{editingId ? "Save Changes" : "Create Voucher"}</button>{editingId && <button type="button" onClick={reset} style={{ ...button, background: "#e2e8f0", color: "#1e293b" }}>Cancel</button>}</div>
        </form>
        {message && <p role="status" style={{ marginBottom: 0, color: "#0f766e", fontSize: 13 }}>{message}</p>}
      </section>}
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
        <h3 style={{ marginTop: 0 }}>Saved Vouchers ({visibleVouchers.length} shown / {vouchers.length} total)</h3>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "10px 0 14px" }}>
          <input aria-label="Search voucher codes" value={voucherSearch} onChange={e => setVoucherSearch(e.target.value)} placeholder="Search voucher code..." style={{ ...field, flex: "1 1 220px", minWidth: 0, marginTop: 0 }} disabled={cloudStatus !== "ready"} />
          <select aria-label="Filter vouchers by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...field, flex: "0 1 190px", marginTop: 0 }} disabled={cloudStatus !== "ready"}>
            {["All", "Active", "Inactive", "Expired", "Limit reached"].map(value => <option key={value}>{value}</option>)}
          </select>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
            <thead><tr>{["Code", "Discount", "Minimum", "Uses", "Expiry", "Status", "Actions"].map(x => <th key={x} style={{ textAlign: "left", padding: 10, background: "#f8fafc", fontSize: 12, borderBottom: "1px solid #e2e8f0" }}>{x}</th>)}</tr></thead>
            <tbody>
              {visibleVouchers.map(item => <tr key={item.id}>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9", fontWeight: 800 }}>{item.code}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{item.type === "percent" ? item.value + "%" : money(item.value)}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{money(item.minPurchase)}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{Number(item.usedCount || 0)} / {item.maxUses == null ? "∞" : item.maxUses}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{item.expiresOn || "No expiry"}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>{status(item)}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #f1f5f9", whiteSpace: "nowrap" }}>{canEdit && <button onClick={() => edit(item)} style={{ ...button, padding: "7px 9px" }}>Edit</button>}{canEdit && canDelete ? " " : null}{canDelete && <button onClick={() => remove(item)} style={{ ...button, padding: "7px 9px", background: "#fee2e2", color: "#991b1b" }}>Delete</button>}</td>
              </tr>)}
              {!vouchers.length && <tr><td colSpan="7" style={{ padding: 16, color: "#64748b" }}>Abhi koi voucher create nahi hua.</td></tr>}{vouchers.length > 0 && !visibleVouchers.length && <tr><td colSpan="7" style={{ padding: 16, color: "#64748b" }}>Koi voucher current search ya status filter se match nahi karta.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
