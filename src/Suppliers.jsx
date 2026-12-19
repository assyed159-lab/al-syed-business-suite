
import React, { useEffect, useMemo, useRef, useState } from "react";
import { getBranchData, saveBranchData, saveBranchDataBatch } from "./storage.js";

const money = value =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });

const cleanPhone = value => String(value || "").replace(/\D/g, "");
const supplierKey = (name, phone) =>
  `${String(name || "").trim().toLowerCase()}|${cleanPhone(phone)}`;

const emptyForm = { name: "", phone: "", company: "", address: "", notes: "" };

export default function Suppliers({ branchId = "", branchIsDefault = false }) {
  const [suppliers, setSuppliers] = useState(() => getBranchData("suppliers", branchId, [], branchIsDefault));
  const [purchases, setPurchases] = useState(() => getBranchData("purchases", branchId, [], branchIsDefault));
  const [payments, setPayments] = useState(() => getBranchData("supplier_payments", branchId, [], branchIsDefault));
  const storageScope = `${branchId || "__unassigned__"}:${branchIsDefault ? "default" : "branch"}`;
  const [loadedScope, setLoadedScope] = useState(storageScope);

  useEffect(() => {
    setSuppliers(getBranchData("suppliers", branchId, [], branchIsDefault));
    setPurchases(getBranchData("purchases", branchId, [], branchIsDefault));
    setPayments(getBranchData("supplier_payments", branchId, [], branchIsDefault));
    setLoadedScope(storageScope);
    setEditingId(null);
    setForm(emptyForm);
  }, [branchId, branchIsDefault, storageScope]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState("");

  // Import suppliers found in historical purchases for every active branch.
  // The scope guard prevents old-branch state from being written into a new branch
  // during the render before its records finish loading.
  useEffect(() => {
    if (loadedScope !== storageScope) return;
    const known = new Set(suppliers.map(x => supplierKey(x.name, x.phone)));
    const missing = [];
    purchases.forEach(p => {
      const key = supplierKey(p.supplier, p.phone);
      if (!p.supplier || known.has(key)) return;
      known.add(key);
      missing.push({
        id: "SUP-LEGACY-" + String(p.id ?? Date.now()) + "-" + missing.length,
        name: String(p.supplier).trim(),
        phone: String(p.phone || "").trim(),
        company: "",
        address: String(p.address || "").trim(),
        notes: "Imported from existing purchase history.",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    });
    if (missing.length) {
      const updated = [...missing, ...suppliers];
      if (saveBranchData("suppliers", branchId, updated)) {
        setSuppliers(updated);
      } else {
        console.warn("Legacy supplier profiles could not be saved; existing supplier state was preserved.");
      }
    }
  }, [purchases, suppliers, branchId, branchIsDefault, loadedScope, storageScope]);

  const summaries = useMemo(() => {
    const map = new Map();
    const ensure = (name, phone = "") => {
      const key = supplierKey(name, phone);
      if (!map.has(key)) map.set(key, {
        key, name: String(name || "Unknown supplier"), phone: phone || "",
        purchases: 0, paid: 0, outstanding: 0, purchaseCount: 0
      });
      return map.get(key);
    };

    suppliers.forEach(s => ensure(s.name, s.phone));
    purchases.forEach(p => {
      const s = ensure(p.supplier, p.phone);
      s.purchases += Number(p.total || 0);
      s.paid += Number(p.paid || 0);
      s.outstanding += Number(p.remaining || 0);
      s.purchaseCount += 1;
    });
    payments.forEach(p => {
      const s = ensure(p.supplier, p.phone);
      s.paid += Number(p.amount || 0);
      s.outstanding -= Number(p.amount || 0);
    });

    return Array.from(map.values()).map(s => ({
      ...s,
      outstanding: Math.max(0, s.outstanding),
      profile: suppliers.find(x => supplierKey(x.name, x.phone) === s.key)
    }));
  }, [suppliers, purchases, payments]);

  const totalSuppliers = summaries.length;
  const totalPurchases = summaries.reduce((sum, s) => sum + s.purchases, 0);
  const totalPaid = summaries.reduce((sum, s) => sum + s.paid, 0);
  const totalDue = summaries.reduce((sum, s) => sum + s.outstanding, 0);

  const updateField = (field, value) => setForm(old => ({ ...old, [field]: value }));

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const saveSupplier = () => {
    if (!form.name.trim()) return alert("Please enter supplier name.");
    const latestSuppliers = getBranchData("suppliers", branchId, [], branchIsDefault);
    const existing = editingId
      ? latestSuppliers.find(s => String(s.id) === String(editingId))
      : null;
    if (editingId && !existing) {
      setSuppliers(latestSuppliers);
      resetForm();
      return alert("Supplier record ab available nahi. Latest supplier list refresh kar di gayi hai.");
    }
    const duplicate = latestSuppliers.find(s =>
      supplierKey(s.name, s.phone) === supplierKey(form.name, form.phone) &&
      String(s.id) !== String(editingId || "")
    );
    if (duplicate) return alert("This supplier is already registered with the same phone number.");

    const record = {
      ...form,
      name: form.name.trim(),
      phone: form.phone.trim(),
      company: form.company.trim(),
      address: form.address.trim(),
      notes: form.notes.trim(),
      id: editingId || Date.now(),
      updatedAt: new Date().toISOString()
    };
    const updated = editingId
      ? latestSuppliers.map(s => String(s.id) === String(editingId) ? record : s)
      : [record, ...latestSuppliers];
    if (editingId && existing) {
      // Keep the supplier's account history linked when their name or phone changes.
      const latestPurchases = getBranchData("purchases", branchId, [], branchIsDefault);
      const latestPayments = getBranchData("supplier_payments", branchId, [], branchIsDefault);
      const oldKey = supplierKey(existing.name, existing.phone);
      const updatedPurchases = latestPurchases.map(item =>
        supplierKey(item.supplier, item.phone) === oldKey
          ? { ...item, supplier: record.name, phone: record.phone }
          : item
      );
      const updatedPayments = latestPayments.map(item =>
        supplierKey(item.supplier, item.phone) === oldKey
          ? { ...item, supplier: record.name, phone: record.phone }
          : item
      );
      const result = saveBranchDataBatch([
        { key: "suppliers", data: updated },
        { key: "purchases", data: updatedPurchases },
        { key: "supplier_payments", data: updatedPayments }
      ], branchId);
      if (!result.success) {
        alert("Supplier update nahi ho saka. Supplier aur account history ki purani entries preserve rakhi gayi hain.");
        return;
      }
      setPurchases(updatedPurchases);
      setPayments(updatedPayments);
    } else if (!saveBranchData("suppliers", branchId, updated)) {
      alert("Supplier save nahi ho saka. Purana supplier record unchanged rakha gaya hai.");
      return;
    }
    setSuppliers(updated);
    resetForm();
    alert(editingId ? "Supplier updated successfully." : "Supplier added successfully.");
  };

  const editSupplier = supplier => {
    setForm({
      name: supplier.name || "", phone: supplier.phone || "",
      company: supplier.company || "", address: supplier.address || "",
      notes: supplier.notes || ""
    });
    setEditingId(supplier.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteSupplier = supplier => {
    if (!window.confirm(`Remove ${supplier.name} from the supplier register? Existing purchase and payment history will be kept.`)) return;
    const latestSuppliers = getBranchData("suppliers", branchId, [], branchIsDefault);
    const updated = latestSuppliers.filter(s => String(s.id) !== String(supplier.id));
    if (updated.length === latestSuppliers.length) {
      setSuppliers(latestSuppliers);
      return alert("Supplier record pehle hi remove ho chuka hai.");
    }
    if (!saveBranchData("suppliers", branchId, updated)) {
      alert("Supplier delete nahi ho saka. Existing supplier record unchanged hai.");
      return;
    }
    setSuppliers(updated);
    if (String(editingId) === String(supplier.id)) resetForm();
  };

  const visible = summaries.filter(s =>
    `${s.name} ${s.phone} ${s.profile?.company || ""} ${s.profile?.address || ""}`
      .toLowerCase().includes(search.toLowerCase().trim())
  );

  return (
    <div className="supplier-page">
      <style>{`
        .supplier-page{padding:4px;color:#17243a;--gold:#c6a15b;--border:#e7ebf2}
        .supplier-page *{box-sizing:border-box}
        .supplier-heading{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:20px}
        .supplier-heading h2{font-size:23px;font-weight:800;margin:0}
        .supplier-heading p{color:#7d899c;font-size:12px;margin:7px 0 0}
        .supplier-tag,.supplier-count{background:#f8f0df;color:#94702f;padding:8px 12px;border-radius:30px;font-size:10px;font-weight:800;white-space:nowrap}
        .supplier-card{background:#fff;border:1px solid var(--border);border-radius:16px;padding:21px;margin-bottom:20px;box-shadow:0 7px 24px #14213a0b}
        .supplier-card h3{font-size:15px;margin:0 0 17px;font-weight:800}
        .supplier-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
        .supplier-field{display:flex;flex-direction:column;gap:7px;min-width:0}
        .supplier-field label{color:#526178;font-size:11px;font-weight:750}
        .supplier-field input,.supplier-field textarea,.supplier-search{width:100%;min-width:0;padding:12px;border:1px solid #dfe5ee;border-radius:10px;background:#fff;color:#17243a;font-size:12px}
        .supplier-field input{height:44px}.supplier-field textarea{min-height:78px;resize:vertical}
        .supplier-field input:focus,.supplier-field textarea:focus,.supplier-search:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 3px #c6a15b20}
        .supplier-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:17px}
        .supplier-btn{display:inline-flex;align-items:center;justify-content:center;min-height:39px;padding:0 15px;border:0;border-radius:9px;font-size:11px;font-weight:800;cursor:pointer}
        .supplier-primary{background:linear-gradient(120deg,#172943,#344c69);color:white}
        .supplier-secondary{background:#f1f4f8;color:#43516a}.supplier-danger{background:#fff0f0;color:#c3434d}
        .supplier-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
        .supplier-kpi{padding:16px;border:1px solid var(--border);border-radius:12px;background:linear-gradient(145deg,#fff,#f8f9fc);min-width:0}
        .supplier-kpi small{display:block;color:#77849a;font-size:10px;font-weight:700}
        .supplier-kpi strong{display:block;margin-top:8px;font-size:17px;color:#172943;overflow-wrap:anywhere}
        .supplier-kpi.due strong{color:#c17d27}.supplier-kpi.paid strong{color:#15966b}
        .supplier-list-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}
        .supplier-list-head h3{margin:0}.supplier-search{max-width:320px;height:42px}
        .supplier-table-wrap{width:100%;overflow-x:auto;border:1px solid var(--border);border-radius:11px}
        .supplier-table{width:100%;min-width:850px;border-collapse:collapse}
        .supplier-table th{background:#f5f7fa;color:#58677e;padding:13px 11px;font-size:10px;text-align:left;text-transform:uppercase;white-space:nowrap}
        .supplier-table td{padding:12px 11px;border-top:1px solid #edf0f5;font-size:11px;color:#43516a;vertical-align:middle}
        .supplier-empty{text-align:center!important;padding:25px!important;color:#929bad!important}
        .supplier-positive{color:#15966b!important;font-weight:800}.supplier-due{color:#c17d27!important;font-weight:800}
        .supplier-row-actions{display:flex;gap:6px}
        @media(max-width:850px){.supplier-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:600px){.supplier-page{padding:0}.supplier-card{padding:15px}.supplier-heading{align-items:flex-start;flex-direction:column}.supplier-heading h2{font-size:20px}.supplier-grid{grid-template-columns:1fr}.supplier-list-head{align-items:stretch;flex-direction:column}.supplier-search{max-width:none}.supplier-kpi strong{font-size:15px}}
      `}</style>

      <div className="supplier-heading">
        <div><h2>Supplier Management</h2><p>Register suppliers and review their purchase and payment balances.</p></div>
        <span className="supplier-tag">AL SYED BUSINESS SUITE</span>
      </div>

      <section className="supplier-card">
        <h3>{editingId ? "Update Supplier Details" : "Register New Supplier"}</h3>
        <div className="supplier-grid">
          <Field label="Supplier Name *" value={form.name} onChange={v => updateField("name", v)} placeholder="Enter supplier name" />
          <Field label="Phone Number" value={form.phone} onChange={v => updateField("phone", v)} placeholder="Enter phone number" />
          <Field label="Company / Business Name" value={form.company} onChange={v => updateField("company", v)} placeholder="Enter company name" />
          <Field label="Address" value={form.address} onChange={v => updateField("address", v)} placeholder="Enter supplier address" />
          <div className="supplier-field" style={{gridColumn:"1 / -1"}}>
            <label>Notes (Optional)</label>
            <textarea value={form.notes} onChange={e => updateField("notes", e.target.value)} placeholder="Additional supplier details" />
          </div>
        </div>
        <div className="supplier-actions">
          <button className="supplier-btn supplier-primary" type="button" onClick={saveSupplier}>{editingId ? "Save Changes" : "+ Add Supplier"}</button>
          {editingId && <button className="supplier-btn supplier-secondary" type="button" onClick={resetForm}>Cancel Edit</button>}
        </div>
      </section>

      <section className="supplier-kpis">
        <div className="supplier-kpi"><small>Registered / Recorded Suppliers</small><strong>{totalSuppliers}</strong></div>
        <div className="supplier-kpi"><small>Total Purchases</small><strong>{money(totalPurchases)}</strong></div>
        <div className="supplier-kpi paid"><small>Total Paid</small><strong>{money(totalPaid)}</strong></div>
        <div className="supplier-kpi due"><small>Total Outstanding</small><strong>{money(totalDue)}</strong></div>
      </section>

      <section className="supplier-card">
        <div className="supplier-list-head">
          <h3>Supplier Register & Account Summary</h3>
          <input className="supplier-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, phone or company..." />
        </div>
        <div className="supplier-table-wrap">
          <table className="supplier-table">
            <thead><tr><th>Supplier</th><th>Phone</th><th>Company</th><th>Purchases</th><th>Purchase Records</th><th>Total Paid</th><th>Outstanding</th><th>Actions</th></tr></thead>
            <tbody>
              {visible.map(s => (
                <tr key={s.key}>
                  <td><strong>{s.name}</strong><div style={{fontSize:10,color:"#8994a6",marginTop:4}}>{s.profile?.address || ""}</div></td>
                  <td>{s.phone || "-"}</td><td>{s.profile?.company || "-"}</td>
                  <td>{money(s.purchases)}</td><td>{s.purchaseCount}</td>
                  <td className="supplier-positive">{money(s.paid)}</td>
                  <td className={s.outstanding > 0 ? "supplier-due" : "supplier-positive"}>{money(s.outstanding)}</td>
                  <td><div className="supplier-row-actions">
                    {s.profile && <><button className="supplier-btn supplier-secondary" type="button" onClick={() => editSupplier(s.profile)}>Edit</button><button className="supplier-btn supplier-danger" type="button" onClick={() => deleteSupplier(s.profile)}>Remove</button></>}
                    {!s.profile && <span style={{fontSize:10,color:"#8994a6"}}>From purchase history</span>}
                  </div></td>
                </tr>
              ))}
              {!visible.length && <tr><td colSpan="8" className="supplier-empty">No suppliers found. Add your first supplier above.</td></tr>}
            </tbody>
          </table>
        </div>
        <p style={{fontSize:10,color:"#8994a6",margin:"12px 0 0"}}>Removing a supplier only removes the register profile. Existing purchase and payment records are kept.</p>
      </section>
    </div>
  );
}

function Field({ label, value, onChange, placeholder }) {
  return <div className="supplier-field"><label>{label}</label><input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder || ""} /></div>;
}
