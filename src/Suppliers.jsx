import React, { useEffect, useMemo, useState } from "react";
import { buildCsv } from "./csvExportUtils.js";
import {
  getCloudBranchSuppliers,
  getCloudBranchPurchases,
  getCloudBranchSupplierPayments,
  commitSupplierPayment,
  saveCloudSupplier,
  deleteCloudSupplier
} from "./supabase.js";

const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const cleanPhone = value => String(value || "").replace(/\D/g, "");
const supplierKey = (id, name, phone) => id
  ? "id:" + String(id)
  : `legacy:${String(name || "").trim().toLowerCase()}|${cleanPhone(phone)}`;
const emptyForm = { name: "", phone: "", company: "", address: "", notes: "" };
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const newIdempotencyKey = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = Math.random()*16|0;
    return (c==="x"?r:(r&0x3|0x8)).toString(16);
  });
};

export default function Suppliers({ branchId = "", canCreatePayment = false }) {
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [payments, setPayments] = useState([]);
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [cloudError, setCloudError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("due-desc");
  const [paymentForm, setPaymentForm] = useState({
    supplierId: "", amount: "", payment_method: "cash",
    payment_date: localDate(), reference: "", note: ""
  });
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState(null);

  const loadCloud = async () => {
    if (!branchId) {
      setCloudStatus("error");
      setCloudError("Pehle active business branch select karein.");
      return;
    }
    setCloudStatus("loading");
    setCloudError("");
    try {
      const [cloudSuppliers, cloudPurchases, cloudPayments] = await Promise.all([
        getCloudBranchSuppliers(branchId),
        getCloudBranchPurchases(branchId),
        getCloudBranchSupplierPayments(branchId)
      ]);
      setSuppliers(cloudSuppliers);
      setPurchases(cloudPurchases);
      setPayments(cloudPayments);
      setCloudStatus("ready");
      return true;
    } catch (error) {
      setCloudStatus("error");
      setCloudError(error?.message || "Cloud supplier records load nahi ho sake.");
      return false;
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!branchId) {
        if (active) {
          setSuppliers([]); setPurchases([]); setPayments([]);
          setCloudStatus("error"); setCloudError("Pehle active business branch select karein.");
        }
        return;
      }
      if (active) { setCloudStatus("loading"); setCloudError(""); }
      try {
        const [a, b, c] = await Promise.all([
          getCloudBranchSuppliers(branchId),
          getCloudBranchPurchases(branchId),
          getCloudBranchSupplierPayments(branchId)
        ]);
        if (!active) return;
        setSuppliers(a); setPurchases(b); setPayments(c); setCloudStatus("ready");
      } catch (error) {
        if (!active) return;
        setCloudStatus("error"); setCloudError(error?.message || "Cloud supplier records load nahi ho sake.");
      }
    };
    setForm(emptyForm); setEditingId(null);
    load();
    return () => { active = false; };
  }, [branchId]);

  const summaries = useMemo(() => {
    const map = new Map();
    const ensure = (id, name, phone = "") => {
      const key = supplierKey(id, name, phone);
      if (!map.has(key)) map.set(key, {
        key, id: id || null, name: String(name || "Unknown supplier"),
        phone: phone || "", purchases: 0, paid: 0, outstanding: 0,
        purchaseCount: 0, paymentCount: 0
      });
      return map.get(key);
    };
    suppliers.forEach(s => ensure(s.id, s.name, s.phone));
    purchases.forEach(p => {
      const s = ensure(p.supplierId, p.supplier, p.phone);
      s.purchases += Number(p.total || 0);
      s.paid += Number(p.paid || 0);
      s.outstanding += Number(p.remaining || 0);
      s.purchaseCount += 1;
    });
    payments.forEach(p => {
      const s = ensure(p.supplierId, p.supplier, p.phone);
      s.paymentCount += 1;
    });
    return Array.from(map.values()).map(s => ({
      ...s,
      outstanding: Math.max(0, s.outstanding),
      profile: suppliers.find(x => String(x.id) === String(s.id))
    }));
  }, [suppliers, purchases, payments]);

  const totalPurchases = summaries.reduce((sum, s) => sum + s.purchases, 0);
  const totalPaid = summaries.reduce((sum, s) => sum + s.paid, 0);
  const totalDue = summaries.reduce((sum, s) => sum + s.outstanding, 0);
  const visible = summaries
    .filter(s => `${s.name} ${s.phone} ${s.profile?.company || ""} ${s.profile?.address || ""}`
      .toLowerCase().includes(search.toLowerCase().trim()))
    .filter(s => balanceFilter === "all"
      || (balanceFilter === "due" && s.outstanding > 0.009)
      || (balanceFilter === "settled" && s.outstanding <= 0.009))
    .sort((a, b) => {
      if (sortOrder === "due-desc") return b.outstanding - a.outstanding || a.name.localeCompare(b.name);
      if (sortOrder === "purchases-desc") return b.purchases - a.purchases || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });

  function exportVisibleSuppliers() {
    if (cloudStatus !== "ready" || !visible.length) return;
    const rows = [
      ["Supplier", "Company", "Purchase Total (PKR)", "Purchase Records", "Paid on Purchases (PKR)", "Outstanding (PKR)", "Record Source"],
      ...visible.map(s => [
        s.name,
        s.profile?.company || "",
        s.purchases,
        s.purchaseCount,
        s.paid,
        s.outstanding,
        s.profile ? "Supplier Register" : "Purchase History"
      ])
    ];
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-suppliers-" + (branchId || "branch") + "-" + date + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const updateField = (field, value) => setForm(old => ({ ...old, [field]: value }));
  const resetForm = () => { setForm(emptyForm); setEditingId(null); };
  const updatePaymentField = (field, value) =>
    setPaymentForm(old => ({ ...old, [field]: value }));

  const payableSuppliers = summaries.filter(s => s.id && s.outstanding > 0.009);
  const selectedPaymentSupplier = payableSuppliers.find(
    s => String(s.id) === String(paymentForm.supplierId)
  );

  const recordSupplierPayment = async () => {
    if (!canCreatePayment) return alert("Aapko supplier payment ki permission nahi di gayi.");
    if (cloudStatus !== "ready" || paymentSaving) return alert("Cloud supplier system ready nahi.");
    if (!selectedPaymentSupplier) return alert("Outstanding balance wala supplier select karein.");
    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) return alert("Payment amount durust enter karein.");
    if (amount > selectedPaymentSupplier.outstanding + 0.001) {
      return alert("Payment supplier ke current outstanding se zyada nahi ho sakti.");
    }
    if (!paymentForm.payment_date) return alert("Payment date select karein.");
    const key = paymentIdempotencyKey || newIdempotencyKey();
    setPaymentIdempotencyKey(key);
    setPaymentSaving(true);
    let committed = false;
    try {
      const session = JSON.parse(localStorage.getItem("alsyed_suite_supabase_session") || "null");
      const businessId = session?.business_id;
      if (!businessId) throw new Error("Active business session nahi mila.");
      await commitSupplierPayment({
        businessId,
        idempotencyKey: key,
        payload: {
          branch_id: branchId,
          supplier_id: selectedPaymentSupplier.id,
          amount: Math.round(amount * 100) / 100,
          payment_method: paymentForm.payment_method,
          payment_date: paymentForm.payment_date,
          reference: paymentForm.reference.trim(),
          note: paymentForm.note.trim()
        }
      });
      committed = true;
      const refreshed = await loadCloud();
      if (!refreshed) {
        alert("Payment successfully post ho gayi hai, lekin list refresh nahi hui. Dobara nayi payment submit na karein; Refresh Cloud Data use karein. Agar retry karna zaroori ho to isi form ko bilkul same rakhein.");
        return;
      }
      setPaymentForm({
        supplierId: "", amount: "", payment_method: "cash",
        payment_date: localDate(), reference: "", note: ""
      });
      setPaymentIdempotencyKey(null);
      alert("Supplier payment cloud ledger mein record ho gayi aur invoices par allocate ho gayi.");
    } catch (error) {
      if (committed) {
        alert("Payment post ho chuki hai, lekin refresh mein masla aya. Nayi payment submit na karein; Refresh Cloud Data use karein.");
      } else {
        alert("Payment ka result confirm nahi ho saka. Isi form ko same details ke saath retry karein; idempotency key duplicate posting se bachayegi. " + (error?.message || "Unknown error"));
      }
    } finally { setPaymentSaving(false); }
  };

  const saveSupplier = async () => {
    if (cloudStatus !== "ready" || saving) return alert("Cloud supplier system ready nahi.");
    if (!form.name.trim()) return alert("Please enter supplier name.");
    const duplicate = suppliers.find(s =>
      String(s.id) !== String(editingId || "") &&
      String(s.name || "").trim().toLowerCase() === form.name.trim().toLowerCase() &&
      cleanPhone(s.phone) === cleanPhone(form.phone)
    );
    if (duplicate) return alert("Same name aur phone wala supplier pehle se registered hai.");
    setSaving(true);
    try {
      await saveCloudSupplier({ branchId, supplierId: editingId, payload: form });
      await loadCloud();
      resetForm();
      alert(editingId ? "Supplier cloud mein update ho gaya." : "Supplier cloud mein save ho gaya.");
    } catch (error) {
      alert("Supplier save nahi ho saka: " + (error?.message || "Unknown error"));
    } finally { setSaving(false); }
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

  const removeSupplier = async summary => {
    if (!summary.profile || summary.purchaseCount > 0 || summary.paymentCount > 0) return;
    if (!window.confirm(`Remove ${summary.name} from this branch supplier register?`)) return;
    setSaving(true);
    try {
      await deleteCloudSupplier({ branchId, supplierId: summary.profile.id });
      await loadCloud();
      if (String(editingId) === String(summary.profile.id)) resetForm();
    } catch (error) {
      alert("Supplier remove nahi ho saka: " + (error?.message || "Existing records ya permissions check karein."));
    } finally { setSaving(false); }
  };

  return (
    <div className="supplier-page">
      <style>{`
        .supplier-page{padding:4px;color:#17243a;--gold:#c6a15b;--border:#e7ebf2}.supplier-page *{box-sizing:border-box}
        .supplier-heading{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:20px}
        .supplier-heading h2{font-size:23px;font-weight:800;margin:0}.supplier-heading p{color:#7d899c;font-size:12px;margin:7px 0 0}
        .supplier-tag{background:#f8f0df;color:#94702f;padding:8px 12px;border-radius:30px;font-size:10px;font-weight:800;white-space:nowrap}
        .supplier-card{background:#fff;border:1px solid var(--border);border-radius:16px;padding:21px;margin-bottom:20px;box-shadow:0 7px 24px #14213a0b}
        .supplier-card h3{font-size:15px;margin:0 0 17px;font-weight:800}
        .supplier-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
        .supplier-field{display:flex;flex-direction:column;gap:7px;min-width:0}.supplier-field label{color:#526178;font-size:11px;font-weight:750}
        .supplier-field input,.supplier-field textarea,.supplier-search{width:100%;min-width:0;padding:12px;border:1px solid #dfe5ee;border-radius:10px;background:#fff;color:#17243a;font-size:12px}
        .supplier-field input,.supplier-field select{height:44px}.supplier-field textarea{min-height:78px;resize:vertical}
        .supplier-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:17px}
        .supplier-btn{display:inline-flex;align-items:center;justify-content:center;min-height:39px;padding:0 15px;border:0;border-radius:9px;font-size:11px;font-weight:800;cursor:pointer}
        .supplier-primary{background:linear-gradient(120deg,#172943,#344c69);color:white}.supplier-secondary{background:#f1f4f8;color:#43516a}.supplier-danger{background:#fff0f0;color:#c3434d}
        .supplier-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
        .supplier-kpi{padding:16px;border:1px solid var(--border);border-radius:12px;background:linear-gradient(145deg,#fff,#f8f9fc);min-width:0}
        .supplier-kpi small{display:block;color:#77849a;font-size:10px;font-weight:700}.supplier-kpi strong{display:block;margin-top:8px;font-size:17px;color:#172943;overflow-wrap:anywhere}
        .supplier-kpi.due strong{color:#c17d27}.supplier-kpi.paid strong{color:#15966b}
        .supplier-list-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap}
        .supplier-list-head h3{margin:0}.supplier-search{max-width:320px;height:42px}
        .supplier-list-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
        .supplier-list-select{height:42px;min-width:145px;padding:0 11px;border:1px solid #dfe5ee;border-radius:10px;background:#fff;color:#43516a;font-size:11px;font-weight:700}
        .supplier-table-wrap{width:100%;overflow-x:auto;border:1px solid var(--border);border-radius:11px}
        .supplier-table{width:100%;min-width:850px;border-collapse:collapse}
        .supplier-table th{background:#f5f7fa;color:#58677e;padding:13px 11px;font-size:10px;text-align:left;text-transform:uppercase;white-space:nowrap}
        .supplier-table td{padding:12px 11px;border-top:1px solid #edf0f5;font-size:11px;color:#43516a;vertical-align:middle}
        .supplier-empty{text-align:center!important;padding:25px!important;color:#929bad!important}
        .supplier-positive{color:#15966b!important;font-weight:800}.supplier-due{color:#c17d27!important;font-weight:800}
        .supplier-row-actions{display:flex;gap:6px}.supplier-status{margin:0 0 14px;padding:10px 13px;border-radius:9px;font-size:12px}
        @media(max-width:850px){.supplier-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:600px){.supplier-page{padding:0}.supplier-card{padding:15px}.supplier-heading{align-items:flex-start;flex-direction:column}.supplier-heading h2{font-size:20px}.supplier-grid{grid-template-columns:1fr}.supplier-list-head{align-items:stretch;flex-direction:column}.supplier-search{max-width:none}.supplier-kpi strong{font-size:15px}}
      `}</style>
      <div className="supplier-heading">
        <div><h2>Supplier Management</h2><p>Cloud supplier register, purchase totals and outstanding balances.</p></div>
        <span className="supplier-tag">AL SYED BUSINESS SUITE</span>
      </div>
      <div className="supplier-status" role="status" style={{background:cloudStatus==="ready"?"#ecfdf5":"#fff7ed",color:cloudStatus==="ready"?"#065f46":"#9a3412"}}>
        {cloudStatus==="ready"?"Cloud supplier records connected • Branch data is live.":cloudStatus==="loading"?"Cloud supplier records loading...":`Cloud supplier records unavailable • ${cloudError}`}
      </div>
      <section className="supplier-card">
        <h3>{editingId ? "Update Supplier Details" : "Register New Supplier"}</h3>
        <div className="supplier-grid">
          <Field label="Supplier Name *" value={form.name} onChange={v=>updateField("name",v)} placeholder="Enter supplier name"/>
          <Field label="Phone Number" value={form.phone} onChange={v=>updateField("phone",v)} placeholder="Enter phone number"/>
          <Field label="Company / Business Name" value={form.company} onChange={v=>updateField("company",v)} placeholder="Enter company name"/>
          <Field label="Address" value={form.address} onChange={v=>updateField("address",v)} placeholder="Enter supplier address"/>
          <div className="supplier-field" style={{gridColumn:"1 / -1"}}>
            <label>Notes (Optional)</label><textarea value={form.notes} onChange={e=>updateField("notes",e.target.value)} placeholder="Additional supplier details"/>
          </div>
        </div>
        <div className="supplier-actions">
          <button className="supplier-btn supplier-primary" type="button" disabled={cloudStatus!=="ready"||saving} onClick={saveSupplier}>{saving?"Saving...":editingId?"Save Changes":"+ Add Supplier"}</button>
          {editingId&&<button className="supplier-btn supplier-secondary" type="button" onClick={resetForm}>Cancel Edit</button>}
          <button className="supplier-btn supplier-secondary" type="button" disabled={cloudStatus==="loading"||saving} onClick={loadCloud}>Refresh Cloud Data</button>
        </div>
      </section>
      {canCreatePayment && <section className="supplier-card">
        <h3>Record Supplier Payment</h3>
        <p style={{fontSize:11,color:"#7d899c",marginTop:-8,marginBottom:16}}>
          Payment secure RPC se post hogi, outstanding purchase invoices par oldest-first allocate hogi aur cash ledger mein entry banegi.
        </p>
        <div className="supplier-grid">
          <div className="supplier-field">
            <label>Supplier *</label>
            <select value={paymentForm.supplierId} onChange={e=>updatePaymentField("supplierId",e.target.value)}>
              <option value="">Select supplier with outstanding</option>
              {payableSuppliers.map(s=><option key={s.id} value={s.id}>{s.name} — Due {money(s.outstanding)}</option>)}
            </select>
          </div>
          <Field label="Payment Amount (PKR) *" value={paymentForm.amount} onChange={v=>updatePaymentField("amount",v)} placeholder="Enter amount"/>
          <div className="supplier-field">
            <label>Payment Method *</label>
            <select value={paymentForm.payment_method} onChange={e=>updatePaymentField("payment_method",e.target.value)}>
              {["cash","jazzcash","easypaisa","bank","card","other"].map(m=><option key={m} value={m}>{m.toUpperCase()}</option>)}
            </select>
          </div>
          <div className="supplier-field">
            <label>Payment Date *</label>
            <input type="date" max={localDate()} value={paymentForm.payment_date} onChange={e=>updatePaymentField("payment_date",e.target.value)}/>
          </div>
          <Field label="Reference / Transaction ID" value={paymentForm.reference} onChange={v=>updatePaymentField("reference",v)} placeholder="Optional reference"/>
          <Field label="Note" value={paymentForm.note} onChange={v=>updatePaymentField("note",v)} placeholder="Optional note"/>
        </div>
        {selectedPaymentSupplier&&<p style={{fontSize:12,color:"#9a6a25",fontWeight:800,margin:"13px 0 0"}}>Current outstanding: {money(selectedPaymentSupplier.outstanding)}</p>}
        <div className="supplier-actions">
          <button className="supplier-btn supplier-primary" type="button" disabled={cloudStatus!=="ready"||paymentSaving||!selectedPaymentSupplier} onClick={recordSupplierPayment}>{paymentSaving?"Posting Payment...":"Record Supplier Payment"}</button>
        </div>
      </section>}
      <section className="supplier-kpis">
        <div className="supplier-kpi"><small>Registered / Recorded Suppliers</small><strong>{summaries.length}</strong></div>
        <div className="supplier-kpi"><small>Total Purchases</small><strong>{money(totalPurchases)}</strong></div>
        <div className="supplier-kpi paid"><small>Total Paid</small><strong>{money(totalPaid)}</strong></div>
        <div className="supplier-kpi due"><small>Total Outstanding</small><strong>{money(totalDue)}</strong></div>
      </section>
      <section className="supplier-card">
        <div className="supplier-list-head">
          <h3>Supplier Register & Account Summary</h3>
          <div className="supplier-list-controls">
            <input className="supplier-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, phone or company..."/>
            <button className="supplier-btn supplier-secondary" type="button" disabled={cloudStatus!=="ready"||!visible.length} onClick={exportVisibleSuppliers}>Export Visible CSV</button>
            <select className="supplier-list-select" aria-label="Filter suppliers by balance" value={balanceFilter} onChange={e=>setBalanceFilter(e.target.value)}>
              <option value="all">All suppliers</option><option value="due">Outstanding only</option><option value="settled">Settled only</option>
            </select>
            <select className="supplier-list-select" aria-label="Sort suppliers" value={sortOrder} onChange={e=>setSortOrder(e.target.value)}>
              <option value="due-desc">Highest outstanding</option><option value="purchases-desc">Highest purchases</option><option value="name-asc">Name A–Z</option>
            </select>
          </div>
        </div>
        <div className="supplier-table-wrap">
          <table className="supplier-table">
            <thead><tr><th>Supplier</th><th>Phone</th><th>Company</th><th>Purchases</th><th>Purchase Records</th><th>Total Paid</th><th>Outstanding</th><th>Actions</th></tr></thead>
            <tbody>
              {visible.map(s=><tr key={s.key}>
                <td><strong>{s.name}</strong><div style={{fontSize:10,color:"#8994a6",marginTop:4}}>{s.profile?.address||""}</div></td>
                <td>{s.phone||"-"}</td><td>{s.profile?.company||"-"}</td><td>{money(s.purchases)}</td><td>{s.purchaseCount}</td>
                <td className="supplier-positive">{money(s.paid)}</td><td className={s.outstanding>0?"supplier-due":"supplier-positive"}>{money(s.outstanding)}</td>
                <td><div className="supplier-row-actions">
                  {s.profile&&<><button className="supplier-btn supplier-secondary" type="button" onClick={()=>editSupplier(s.profile)}>Edit</button>
                  <button className="supplier-btn supplier-danger" type="button" disabled={saving||s.purchaseCount>0||s.paymentCount>0} title={s.purchaseCount>0||s.paymentCount>0?"Existing financial history must be retained":"Remove supplier"} onClick={()=>removeSupplier(s)}>{s.purchaseCount>0||s.paymentCount>0?"History Linked":"Remove"}</button></>}
                  {!s.profile&&<span style={{fontSize:10,color:"#8994a6"}}>From purchase history</span>}
                </div></td>
              </tr>)}
              {!visible.length&&<tr><td colSpan="8" className="supplier-empty">{search.trim() || balanceFilter !== "all" ? "No suppliers match the current search or balance filter." : "No suppliers found. Add your first supplier above."}</td></tr>}
            </tbody>
          </table>
        </div>
        <p style={{fontSize:10,color:"#8994a6",margin:"12px 0 0"}}>Supplier account paid and due values come from cloud purchase balances. Historical supplier records remain linked to their purchase history.</p>
      </section>
    </div>
  );
}

function Field({label,value,onChange,placeholder}) {
  return <div className="supplier-field"><label>{label}</label><input value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder||""}/></div>;
}
