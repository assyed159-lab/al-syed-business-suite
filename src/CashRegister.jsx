import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { csvCell } from "./csvExportUtils.js";
import { getPakistanDateKey, getRequiredCashRegisterClosingMethods, validateCashRegisterClosing } from "./cashRegisterClosingUtils.js";
import {
  createCashRegisterRequest,
  getCashRegisterTransactions,
  reviewCashRegisterRequest,
  getBusinessBranches,
  getCashLedgerSummary,
  createCashOpeningBalance,
  closeCashRegisterDay,
  getCashRegisterClosings,
  getCurrentBranchPermissions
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

export default function CashRegister({ user, branchId = "" }) {
  const isAdmin = user?.role === "admin";
  const [rows, setRows] = useState([]);
  const branchPermissionContextKey = `${user?.user?.id || user?.id || ""}:${branchId}`;
  const [branchPermissionsState, setBranchPermissionsState] = useState({ contextKey: "", permissions: {} });
  const [permissionsLoading, setPermissionsLoading] = useState(!isAdmin);
  const branchPermissions = branchPermissionsState.contextKey === branchPermissionContextKey
    ? branchPermissionsState.permissions
    : {};
  const canView = isAdmin || branchPermissions.cash_register?.view === true;
  const canRequestCashIn = isAdmin || branchPermissions.cash_register?.request_cash_in === true;
  const canRequestCashOut = isAdmin || branchPermissions.cash_register?.request_cash_out === true;
  const canApprove = isAdmin || branchPermissions.cash_register?.approve === true;
  const canReject = isAdmin || branchPermissions.cash_register?.reject === true;
  const [ledgerSummary, setLedgerSummary] = useState(null);
  const [closingHistory, setClosingHistory] = useState([]);
  const [branches, setBranches] = useState([]);
  const [type, setType] = useState("cash_out");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [openingMethod, setOpeningMethod] = useState("cash");
  const [openingAmount, setOpeningAmount] = useState("");
  const [openingReference, setOpeningReference] = useState("");
  const [closingDate, setClosingDate] = useState(() => getPakistanDateKey());
  const [closingCounts, setClosingCounts] = useState({ cash: "", jazzcash: "", easypaisa: "", bank: "", card: "", other: "" });
  const [closingNote, setClosingNote] = useState("");
  const [closingResult, setClosingResult] = useState(null);
  const [reviewNotes, setReviewNotes] = useState({});
  const [transactionSearch, setTransactionSearch] = useState("");
  const [transactionStatus, setTransactionStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadSequence.current;
    setLoading(true);
    setError("");
    // A refresh invalidates the previous snapshot immediately. If the network
    // read fails, daily closing must stay disabled rather than reconciling
    // against an old ledger balance from before the refresh.
    setLedgerSummary(null);
    setClosingHistory([]);
    try {
      const [result, summary, history] = await Promise.all([
        getCashRegisterTransactions(branchId),
        isAdmin && branchId ? getCashLedgerSummary(branchId) : Promise.resolve(null),
        isAdmin && branchId ? getCashRegisterClosings(branchId) : Promise.resolve([])
      ]);
      if (requestId !== loadSequence.current) return;
      setRows(Array.isArray(result) ? result : []);
      setLedgerSummary(summary);
      setClosingHistory(Array.isArray(history) ? history : []);
    } catch (e) {
      if (requestId === loadSequence.current) {
        setError(e.message || "Cash register data load nahi ho saka.");
      }
    } finally {
      if (requestId === loadSequence.current) setLoading(false);
    }
  }, [branchId, isAdmin]);

  // Invalidate outstanding reads when this workspace is unmounted. Branch changes
  // remount the workspace, so late responses from the previous context are ignored.
  useEffect(() => () => {
    loadSequence.current += 1;
  }, []);

  useEffect(() => {
    let active = true;
    if (isAdmin) {
      setBranchPermissionsState({ contextKey: branchPermissionContextKey, permissions: {} });
      setPermissionsLoading(false);
      return () => { active = false; };
    }
    setPermissionsLoading(true);
    setBranchPermissionsState({ contextKey: branchPermissionContextKey, permissions: {} });
    getCurrentBranchPermissions(branchId)
      .then(permissions => {
        if (active) setBranchPermissionsState({ contextKey: branchPermissionContextKey, permissions: permissions || {} });
      })
      .catch(e => {
        if (active) setError(e.message || "Cash Register permissions load nahi ho sakin.");
      })
      .finally(() => {
        if (active) setPermissionsLoading(false);
      });
    return () => { active = false; };
  }, [branchId, isAdmin, branchPermissionContextKey]);

  useEffect(() => {
    if (isAdmin || canView) load();
    else if (!permissionsLoading) {
      setRows([]);
      setLedgerSummary(null);
      setClosingHistory([]);
      setLoading(false);
    }
  }, [load, isAdmin, canView, permissionsLoading]);

  useEffect(() => {
    if (type === "cash_in" && !canRequestCashIn && canRequestCashOut) setType("cash_out");
    if (type === "cash_out" && !canRequestCashOut && canRequestCashIn) setType("cash_in");
  }, [type, canRequestCashIn, canRequestCashOut]);

  useEffect(() => {
    let active = true;
    getBusinessBranches().then(list => {
      if (!active) return;
      const available = Array.isArray(list) ? list.filter(branch => branch.is_active) : [];
      setBranches(available);

    }).catch(e => { if (active) setError(e.message || "Branches load nahi ho sakin."); });
    return () => { active = false; };
  }, []);

  function exportTransactionsCsv() {
    if (!canView || visibleRows.length === 0) return;
    const columns = [
      ["Date", row => row.created_at ? new Date(row.created_at).toLocaleString("en-PK") : ""],
      ["Branch", row => branches.find(branch => branch.id === row.branch_id)?.name || row.branch_id || ""],
      ["Type", row => row.transaction_type === "cash_in" ? "Cash In" : "Cash Out"],
      ["Amount (PKR)", row => Number(row.amount || 0).toFixed(2)],
      ["Status", row => row.status || ""],
      ["Reason", row => row.reason || ""],
      ["Notes", row => row.notes || ""],
      ["Review Note", row => row.review_note || ""],
      ["Request ID", row => row.id || ""]
    ];
    // Use the shared, tested CSV sanitizer so leading spaces/control characters
    // cannot hide spreadsheet formula prefixes in user-entered fields.
    const csv = [
      columns.map(([label]) => csvCell(label)).join(","),
      ...visibleRows.map(row => columns.map(([, getValue]) => csvCell(getValue(row))).join(","))
    ].join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.href = url;
    link.download = "cash-register-" + date + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const visibleRows = useMemo(() => {
    const query = transactionSearch.trim().toLocaleLowerCase();
    return rows.filter(row => {
      if (transactionStatus !== "all" && row.status !== transactionStatus) return false;
      if (!query) return true;
      const branchName = branches.find(branch => branch.id === row.branch_id)?.name || "";
      const searchable = [
        row.transaction_type, row.status, row.amount, row.reason, row.notes,
        row.review_note, row.id, branchName
      ].join(" ").toLocaleLowerCase();
      return searchable.includes(query);
    });
  }, [rows, branches, transactionSearch, transactionStatus]);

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
      if ((type === "cash_in" && !canRequestCashIn) || (type === "cash_out" && !canRequestCashOut)) {
        throw new Error("Is Cash Register action ki permission nahi di gayi.");
      }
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
      if ((status === "approved" && !canApprove) || (status === "rejected" && !canReject)) {
        throw new Error("Is review action ki permission nahi di gayi.");
      }
      await reviewCashRegisterRequest(row.id, status, reviewNotes[row.id] || "");
      setMessage(status === "approved" ? "Cash request approve ho gayi aur ledger mein post ho gayi." : "Cash request reject ho gayi.");
      await load();
    } catch (e) {
      setError(e.message || "Review save nahi hui.");
    } finally { setBusy(false); }
  }

  async function submitDailyClosing(event) {
    event.preventDefault();
    if (!isAdmin) {
      setError("Daily closing sirf business admin save kar sakta hai.");
      return;
    }
    const validationError = validateCashRegisterClosing({ closingDate, closingCounts, closingHistory, ledgerSummary });
    if (validationError) {
      setError(validationError);
      setMessage("");
      setClosingResult(null);
      return;
    }
    setBusy(true); setError(""); setMessage(""); setClosingResult(null);
    try {
      const result = await closeCashRegisterDay({
        branchId,
        closingDate,
        countedBalances: closingCounts,
        note: closingNote
      });
      setClosingResult(result);
      setMessage("Daily closing save ho gayi. Variance report neeche available hai.");
      setClosingCounts({ cash: "", jazzcash: "", easypaisa: "", bank: "", card: "", other: "" });
      setClosingNote("");
      await load();
    } catch (e) {
      setError(e.message || "Daily closing save nahi hui.");
    } finally { setBusy(false); }
  }

  async function submitOpeningBalance(event) {
    event.preventDefault();
    if (!isAdmin) {
      setError("Opening balance sirf business admin record kar sakta hai.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      await createCashOpeningBalance({
        branchId,
        paymentMethod: openingMethod,
        amount: openingAmount,
        reference: openingReference
      });
      setOpeningAmount("");
      setOpeningReference("");
      setMessage("Opening balance ledger mein record ho gaya.");
      await load();
    } catch (e) {
      setError(e.message || "Opening balance save nahi hui.");
    } finally { setBusy(false); }
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: 22, color: "#0f172a" }}>
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0 }}>Cash Register</h2>
        <p style={{ color: "#64748b", margin: "6px 0 0" }}>Cash In / Cash Out requests aur approval history.</p>
      </div>

      {permissionsLoading && <p style={{ color: "#64748b" }}>Cash Register permissions load ho rahi hain...</p>}
      {!permissionsLoading && !canView && <div role="alert" style={{ padding: 14, borderRadius: 9, background: "#fff7ed", color: "#9a3412" }}>Aapko Cash Register dekhne ki permission nahi di gayi. Business admin se access enable karwayein.</div>}
      {canView && (error || message) && <div role="status" style={{ padding: 12, borderRadius: 9, marginBottom: 16, background: error ? "#fef2f2" : "#ecfdf5", color: error ? "#b91c1c" : "#047857" }}>{error || message}</div>}

      {isAdmin && <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, marginBottom: 20 }}>
        <h3 style={{ margin: "0 0 6px" }}>Actual Ledger Balances</h3>
        <p style={{ color: "#64748b", fontSize: 13, margin: "0 0 14px" }}>Balances approved aur recorded ledger movements se calculate hotay hain. Cash physical drawer hai; JazzCash, Easypaisa aur Bank alag rehte hain.</p>
        {!branchId ? <p style={{ color: "#b45309" }}>Ledger balance dekhne ke liye branch select karein.</p> : !ledgerSummary ? <p style={{ color: "#64748b" }}>Ledger summary available nahi.</p> : <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
            {["cash", "jazzcash", "easypaisa", "bank", "card", "other"].map(method => {
              const item = ledgerSummary.methods.find(entry => String(entry.payment_method).toLowerCase() === method);
              return <div key={method} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                <small style={{ textTransform: "capitalize", color: "#475569" }}>{method === "cash" ? "Physical Cash" : method}</small>
                <h3 style={{ margin: "8px 0 4px" }}>{money(item?.balance || 0)}</h3>
                <small style={{ color: "#64748b" }}>In {money(item?.money_in || 0)} · Out {money(item?.money_out || 0)}</small>
              </div>;
            })}
          </div>
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <strong>All ledger methods total</strong><strong>{money(ledgerSummary.totals.balance)}</strong>
          </div>
          <small style={{ display: "block", color: "#64748b", marginTop: 8 }}>Opening balance tab tak zero rahega jab tak approved opening-balance entry record na ho. Card/Other methods separate ledger totals mein aa sakte hain.</small>
        </>}
      </section>}

      {canView && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 20 }}>
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}><small>Approved Cash In</small><h3>{money(totals.cashIn)}</h3></div>
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}><small>Approved Cash Out</small><h3>{money(totals.cashOut)}</h3></div>
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}><small>Pending Requests</small><h3>{totals.pending}</h3></div>
      </div>}

      {isAdmin && (
        <form onSubmit={submitOpeningBalance} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, marginBottom: 22 }}>
          <h3 style={{ margin: "0 0 6px" }}>Opening Balance (Admin Only)</h3>
          <p style={{ color: "#64748b", fontSize: 13, margin: "0 0 14px" }}>Sirf verified starting amount enter karein. Har branch aur payment method ka opening balance aik martaba record ho sakta hai.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
            <label>Account / Method<select value={openingMethod} onChange={e => setOpeningMethod(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }}><option value="cash">Physical Cash</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option><option value="bank">Bank</option><option value="card">Card</option><option value="other">Other</option></select></label>
            <label>Verified Opening Amount (PKR)<input type="number" min="0.01" max="999999999999" step="0.01" required value={openingAmount} onChange={e => setOpeningAmount(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Enter counted amount" /></label>
            <label>Reference / Note (optional)<input maxLength={160} value={openingReference} onChange={e => setOpeningReference(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="e.g. counted drawer / bank statement" /></label>
          </div>
          <button disabled={busy || user?.offline || !branchId} style={{ ...buttonStyle, marginTop: 14, opacity: busy || user?.offline || !branchId ? .55 : 1 }}>{busy ? "Please wait..." : "Record Opening Balance"}</button>
          {!branchId && <p style={{ color: "#b45309", marginBottom: 0 }}>Pehle branch select karein.</p>}
          {user?.offline && <p style={{ color: "#b45309", marginBottom: 0 }}>Opening balance record karne ke liye online hona zaroori hai.</p>}
        </form>
      )}

      {isAdmin && (
        <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, marginBottom: 22 }}>
          <h3 style={{ margin: "0 0 6px" }}>Daily Closing & Variance</h3>
          <p style={{ color: "#64748b", fontSize: 13, margin: "0 0 14px" }}>Har account ka actual counted balance enter karein. System balance ledger se compare hoga; closing report ledger mein koi cash movement add nahi karti.</p>
          <form onSubmit={submitDailyClosing}>
            <label>Closing Date<input type="date" required max={getPakistanDateKey()} value={closingDate} onChange={e => setClosingDate(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6, maxWidth: 240 }} /></label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginTop: 12 }}>
              {["cash", "jazzcash", "easypaisa", "bank", "card", "other"].map(method => (
                <label key={method} style={{ textTransform: "capitalize" }}>{method === "cash" ? "Physical Cash Count" : method + " Count"}
                  <input type="number" min="0" step="0.01" required={getRequiredCashRegisterClosingMethods(ledgerSummary).includes(method)} value={closingCounts[method]} onChange={e => setClosingCounts(old => ({ ...old, [method]: e.target.value }))} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Actual counted amount" />
                </label>
              ))}
            </div>
            <label style={{ display: "block", marginTop: 12 }}>Closing Note (optional)
              <input maxLength={1000} value={closingNote} onChange={e => setClosingNote(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Short closing note / explanation" />
            </label>
            <button type="submit" disabled={busy || user?.offline || !branchId || !ledgerSummary} style={{ ...buttonStyle, marginTop: 14, opacity: busy || user?.offline || !branchId || !ledgerSummary ? .55 : 1 }}>{busy ? "Please wait..." : "Save Daily Closing"}</button>
            {!ledgerSummary && branchId && <p role="status" style={{ color: "#b45309", marginBottom: 0 }}>Ledger balances load hone ke baad hi daily closing save ho sakti hai. Refresh karein.</p>}
            {!branchId && <p style={{ color: "#b45309", marginBottom: 0 }}>Pehle branch select karein.</p>}
          </form>
          {closingResult && <div style={{ marginTop: 16, borderTop: "1px solid #e2e8f0", paddingTop: 14 }}>
            <strong>Closing saved · {closingResult.closing_date}</strong>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginTop: 10 }}>
              {Object.keys(closingResult.variances).map(method => (
                <div key={method} style={{ background: "#f8fafc", borderRadius: 8, padding: 10 }}>
                  <small style={{ textTransform: "capitalize" }}>{method} variance</small>
                  <strong style={{ display: "block", marginTop: 5, color: Number(closingResult.variances[method]) === 0 ? "#047857" : "#b45309" }}>{money(closingResult.variances[method])}</strong>
                  <small style={{ color: "#64748b" }}>System {money(closingResult.system_balances[method] || 0)} · Counted {money(closingResult.counted_balances[method])}</small>
                </div>
              ))}
            </div>
            <p style={{ marginBottom: 0, fontWeight: 700 }}>Total absolute variance: {money(closingResult.total_variance)}</p>
          </div>}
        </section>
      )}

      {isAdmin && (
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, marginBottom: 22 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: "0 0 5px" }}>Daily Closing History</h3>
            <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>Selected branch ki saved closing reports. Read-only audit history.</p>
          </div>
          <button type="button" onClick={load} disabled={loading} style={{ ...buttonStyle, background: "#475569" }}>Refresh History</button>
        </div>
        {!branchId ? <p style={{ color: "#b45309" }}>History dekhne ke liye branch select karein.</p> : loading ? <p>Closing history load ho rahi hai...</p> : closingHistory.length === 0 ? <p style={{ color: "#64748b" }}>Is branch ki abhi koi daily closing saved nahi.</p> : (
          <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
            {closingHistory.map(record => (
              <article key={record.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <strong>{record.closing_date}</strong>
                  <small style={{ color: "#64748b" }}>Closed {record.closed_at ? new Date(record.closed_at).toLocaleString("en-PK") : ""}</small>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 8, marginTop: 10 }}>
                  {Object.keys(record.variances || {}).map(method => (
                    <div key={method} style={{ background: "#f8fafc", borderRadius: 8, padding: 10 }}>
                      <small style={{ textTransform: "capitalize" }}>{method}</small>
                      <strong style={{ display: "block", marginTop: 4, color: Number(record.variances[method]) === 0 ? "#047857" : "#b45309" }}>{money(record.variances[method])}</strong>
                      <small style={{ color: "#64748b" }}>System {money(record.system_balances?.[method] || 0)} · Counted {money(record.counted_balances?.[method] || 0)}</small>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <strong>Total absolute variance: {money(record.total_variance)}</strong>
                  {record.note && <span style={{ color: "#64748b" }}>Note: {record.note}</span>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      )}

      {canView && (canRequestCashIn || canRequestCashOut) && <form onSubmit={submitRequest} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, marginBottom: 22 }}>
        <h3 style={{ marginTop: 0 }}>New Cash Request</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
          
          <label>Type<select value={type} onChange={e => setType(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }}>{canRequestCashOut && <option value="cash_out">Cash Out</option>}{canRequestCashIn && <option value="cash_in">Cash In</option>}</select></label>
          <label>Amount (PKR)<input type="number" min="0.01" max="999999999999" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Enter amount" /></label>
          <label>Reason<input required maxLength={200} value={reason} onChange={e => setReason(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="e.g. Shop expense / opening cash" /></label>
          <label>Notes (optional)<input maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Additional details" /></label>
        </div>
        <button disabled={busy || user?.offline || !branchId} style={{ ...buttonStyle, marginTop: 14, opacity: busy || user?.offline || !branchId ? .55 : 1 }}>{busy ? "Please wait..." : "Submit Request"}</button>
        {user?.offline && <p style={{ color: "#b45309", marginBottom: 0 }}>Offline mode mein cash request submit nahi ho sakti. Internet reconnect karein.</p>}
      </form>}

      {canView && (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Transaction Requests</h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={exportTransactionsCsv} disabled={visibleRows.length === 0} style={{ ...buttonStyle, background: "#0f766e", opacity: visibleRows.length === 0 ? .55 : 1 }}>Export CSV</button>
          <button type="button" onClick={load} disabled={loading} style={{ ...buttonStyle, background: "#475569" }}>Refresh</button>
        </div>
      </div>

      {canView && rows.length > 0 && <div style={{ display: "grid", gridTemplateColumns: "minmax(220px,1fr) minmax(150px,220px)", gap: 10, marginBottom: 12 }}>
        <input aria-label="Search cash register requests" value={transactionSearch} onChange={event => setTransactionSearch(event.target.value)} placeholder="Search reason, branch, amount, ID..." style={fieldStyle} />
        <select aria-label="Filter requests by status" value={transactionStatus} onChange={event => setTransactionStatus(event.target.value)} style={fieldStyle}>
          <option value="all">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
        </select>
      </div>}
      {loading ? <p>Loading cash register...</p> : rows.length === 0 ? <p style={{ color: "#64748b" }}>Abhi koi cash request nahi hai.</p> : visibleRows.length === 0 ? <p style={{ color: "#64748b" }}>Search/filter ke mutabiq koi request nahi mili.</p> : (
        <div style={{ display: "grid", gap: 12 }}>
          {visibleRows.map(row => (
            <article key={row.id} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div><strong>{row.transaction_type === "cash_in" ? "Cash In" : "Cash Out"} · {money(row.amount)} · {branches.find(branch => branch.id === row.branch_id)?.name || "Branch"}</strong><p style={{ margin: "5px 0", color: "#475569" }}>{row.reason}</p>{row.notes && <p style={{ margin: "4px 0", color: "#64748b" }}>{row.notes}</p>}<small style={{ color: "#64748b" }}>{new Date(row.created_at).toLocaleString("en-PK")}</small></div>
                <strong style={{ color: row.status === "approved" ? "#047857" : row.status === "rejected" ? "#b91c1c" : "#b45309", textTransform: "capitalize" }}>{row.status}</strong>
              </div>
              {row.review_note && <p style={{ marginBottom: 0, color: "#64748b" }}>Admin note: {row.review_note}</p>}
              {(canApprove || canReject) && row.status === "pending" && (
                <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "minmax(180px,1fr) auto auto", gap: 8 }}>
                  <input maxLength={1000} value={reviewNotes[row.id] || ""} onChange={e => setReviewNotes(v => ({ ...v, [row.id]: e.target.value }))} style={fieldStyle} placeholder="Review note (optional)" />
                  {canApprove && <button disabled={busy} onClick={() => review(row, "approved")} style={{ ...buttonStyle, background: "#047857" }}>Approve</button>}
                  {canReject && <button disabled={busy} onClick={() => review(row, "rejected")} style={{ ...buttonStyle, background: "#b91c1c" }}>Reject</button>}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      </>)}
      {canView && <p style={{ color: "#64748b", fontSize: 12, marginTop: 16 }}>Request totals approval history hain. Actual available balance upar unified ledger se calculate hota hai; purani unlinked payments aur opening balances automatically add nahi kiye gaye.</p>}
    </div>
  );
}
