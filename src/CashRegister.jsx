import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  createCashRegisterRequest,
  getCashRegisterTransactions,
  reviewCashRegisterRequest,
  getBusinessBranches
} from "./supabase.js";

const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const fieldStyle = {
  width: "100%", boxSizing: "border-box", padding: "11px 12px",
  border: "1px solid #cbd5e1", borderRadius: 9, fontSize: 14
};
const buttonStyle = {
  border: 0, borderRadius: 9, padding: "10px 14px",
  background: "#0f172a", color: "#fff", fontWeight: 700, cursor: "pointer"
};

export default function CashRegister({ user }) {
  const isAdmin = user?.role === "admin";
  const [rows, setRows] = useState([]);
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState("");
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState("");
  const [type, setType] = useState("cash_out");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [reviewNotes, setReviewNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await getCashRegisterTransactions(branchId);
      setRows(Array.isArray(result) ? result : []);
    } catch (e) {
      setError(e.message || "Cash register data load nahi ho saka.");
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let active = true;
    getBusinessBranches().then(list => {
      if (!active) return;
      const available = Array.isArray(list) ? list.filter(branch => branch.is_active) : [];
      setBranches(available);
      setBranchId(current => current || available.find(branch => branch.is_default)?.id || available[0]?.id || "");
    }).catch(e => { if (active) setError(e.message || "Branches load nahi ho sakin."); });
    return () => { active = false; };
  }, []);

  const totals = useMemo(() => {
    const approved = rows.filter(row => row.status === "approved");
    return {
      cashIn: approved.filter(row => row.transaction_type === "cash_in").reduce((s, r) => s + Number(r.amount || 0), 0),
      cashOut: approved.filter(row => row.transaction_type === "cash_out").reduce((s, r) => s + Number(r.amount || 0), 0),
      pending: rows.filter(row => row.status === "pending").length
    };
  }, [rows]);

  async function submitRequest(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      await createCashRegisterRequest({ transactionType: type, amount, reason, notes, branchId });
      setAmount(""); setReason(""); setNotes("");
      setMessage("Cash request Pending mein save ho gayi.");
      await load();
    } catch (e) {
      setError(e.message || "Request save nahi hui.");
    } finally { setBusy(false); }
  }

  async function review(row, status) {
    setBusy(true); setError(""); setMessage("");
    try {
      await reviewCashRegisterRequest(row.id, status, reviewNotes[row.id] || "");
      setMessage(status === "approved" ? "Cash request approve ho gayi." : "Cash request reject ho gayi.");
      await load();
    } catch (e) {
      setError(e.message || "Review save nahi hui.");
    } finally { setBusy(false); }
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: 22, color: "#0f172a" }}>
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0 }}>Cash Register</h2>
        <p style={{ color: "#64748b", margin: "6px 0 0" }}>Cash In / Cash Out requests aur approval history.</p>
      </div>

      {(error || message) && <div role="status" style={{ padding: 12, borderRadius: 9, marginBottom: 16, background: error ? "#fef2f2" : "#ecfdf5", color: error ? "#b91c1c" : "#047857" }}>{error || message}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 20 }}>
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}><small>Approved Cash In</small><h3>{money(totals.cashIn)}</h3></div>
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}><small>Approved Cash Out</small><h3>{money(totals.cashOut)}</h3></div>
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}><small>Pending Requests</small><h3>{totals.pending}</h3></div>
      </div>

      <form onSubmit={submitRequest} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, marginBottom: 22 }}>
        <h3 style={{ marginTop: 0 }}>New Cash Request</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
          <label>Branch<select required value={branchId} onChange={e => setBranchId(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }}><option value="">Select branch</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
          <label>Type<select value={type} onChange={e => setType(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }}><option value="cash_out">Cash Out</option><option value="cash_in">Cash In</option></select></label>
          <label>Amount (PKR)<input type="number" min="0.01" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Enter amount" /></label>
          <label>Reason<input required value={reason} onChange={e => setReason(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="e.g. Shop expense / opening cash" /></label>
          <label>Notes (optional)<input value={notes} onChange={e => setNotes(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Additional details" /></label>
        </div>
        <button disabled={busy || user?.offline || !branchId} style={{ ...buttonStyle, marginTop: 14, opacity: busy || user?.offline || !branchId ? .55 : 1 }}>{busy ? "Please wait..." : "Submit Request"}</button>
        {user?.offline && <p style={{ color: "#b45309", marginBottom: 0 }}>Offline mode mein cash request submit nahi ho sakti. Internet reconnect karein.</p>}
      </form>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Transaction Requests</h3>
        <button onClick={load} disabled={loading} style={{ ...buttonStyle, background: "#475569" }}>Refresh</button>
      </div>

      {loading ? <p>Loading cash register...</p> : rows.length === 0 ? <p style={{ color: "#64748b" }}>Abhi koi cash request nahi hai.</p> : (
        <div style={{ display: "grid", gap: 12 }}>
          {rows.map(row => (
            <article key={row.id} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div><strong>{row.transaction_type === "cash_in" ? "Cash In" : "Cash Out"} · {money(row.amount)} · {branches.find(branch => branch.id === row.branch_id)?.name || "Branch"} · {branches.find(branch => branch.id === row.branch_id)?.name || "Branch"}</strong><p style={{ margin: "5px 0", color: "#475569" }}>{row.reason}</p>{row.notes && <p style={{ margin: "4px 0", color: "#64748b" }}>{row.notes}</p>}<small style={{ color: "#64748b" }}>{new Date(row.created_at).toLocaleString("en-PK")}</small></div>
                <strong style={{ color: row.status === "approved" ? "#047857" : row.status === "rejected" ? "#b91c1c" : "#b45309", textTransform: "capitalize" }}>{row.status}</strong>
              </div>
              {row.review_note && <p style={{ marginBottom: 0, color: "#64748b" }}>Admin note: {row.review_note}</p>}
              {isAdmin && row.status === "pending" && (
                <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "minmax(180px,1fr) auto auto", gap: 8 }}>
                  <input value={reviewNotes[row.id] || ""} onChange={e => setReviewNotes(v => ({ ...v, [row.id]: e.target.value }))} style={fieldStyle} placeholder="Admin review note (optional)" />
                  <button disabled={busy} onClick={() => review(row, "approved")} style={{ ...buttonStyle, background: "#047857" }}>Approve</button>
                  <button disabled={busy} onClick={() => review(row, "rejected")} style={{ ...buttonStyle, background: "#b91c1c" }}>Reject</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      <p style={{ color: "#64748b", fontSize: 12, marginTop: 16 }}>Cash In / Cash Out totals sirf approved requests se calculate hote hain. Ye opening balance ya POS sales ka complete cash balance abhi nahi hai.</p>
    </div>
  );
}
