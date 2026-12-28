import React, { useEffect, useRef, useState } from "react";
import { Wallet, Plus } from "lucide-react";
import { buildCsv } from "./csvExportUtils.js";
import {
  getCloudSessionContext,
  createCloudIdempotencyKey,
  getCloudBranchExpenses,
  commitExpense
} from "./supabase.js";

const CATEGORIES = [
  "Shop Rent",
  "Electricity Bill",
  "Water Bill",
  "Internet Bill",
  "Salary",
  "Transport",
  "Packaging",
  "Marketing",
  "Maintenance",
  "Other"
];

const PAYMENT_METHODS = ["Cash", "JazzCash", "Easypaisa", "Bank", "Card"];

const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

export default function Expenses({ branchId = "", canCreate = false }) {
  const [expenses, setExpenses] = useState([]);
  const [category, setCategory] = useState("Shop Rent");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [cloudError, setCloudError] = useState("");
  const [saving, setSaving] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [historyCategory, setHistoryCategory] = useState("All");
  const idempotencyKeyRef = useRef(null);

  async function refreshExpenses() {
    const rows = await getCloudBranchExpenses(branchId);
    setExpenses(rows);
    return rows;
  }

  useEffect(() => {
    let active = true;
    setExpenses([]);
    setCloudStatus("loading");
    setCloudError("");
    idempotencyKeyRef.current = null;
    (async () => {
      try {
        const session = getCloudSessionContext();
        if (!session.online) throw new Error("Expenses ke liye online Supabase login zaroori hai.");
        if (!branchId) throw new Error("Pehle active business branch select karein.");
        const rows = await getCloudBranchExpenses(branchId);
        if (!active) return;
        setExpenses(rows);
        setCloudStatus("ready");
      } catch (error) {
        if (!active) return;
        setCloudStatus("error");
        setCloudError(error?.message || "Cloud expense history load nahi hui.");
      }
    })();
    return () => { active = false; };
  }, [branchId]);

  const totalExpenses = expenses.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );

  const visibleExpenses = expenses
    .filter(item => historyCategory === "All" || String(item.category || "") === historyCategory)
    .filter(item => {
      const query = historySearch.trim().toLowerCase();
      return !query || [item.category, item.description, item.date, item.paymentMethod]
        .some(value => String(value || "").toLowerCase().includes(query));
    })
    .slice()
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  function exportVisibleExpenses() {
    if (cloudStatus !== "ready" || !visibleExpenses.length) return;
    const rows = [
      ["Expense Date", "Category", "Payment Method", "Amount (PKR)"],
      ...visibleExpenses.map(item => [
        item.date || "",
        item.category || "",
        item.paymentMethod || item.payment_method || "",
        Number(item.amount || 0)
      ])
    ];
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const dateLabel = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-expenses-" + (branchId || "branch") + "-" + dateLabel + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function addExpense() {
    if (!canCreate) return alert("Aapko expense create karne ki permission nahi di gayi.");
    if (saving) return;
    if (cloudStatus !== "ready") {
      alert("Cloud expense system ready nahi. Local saving disabled hai.");
      return;
    }
    const value = Number(amount);
    if (!description.trim()) return alert("Expense description enter karein.");
    if (!Number.isFinite(value) || value <= 0 || value > 999999999999) {
      return alert("Valid expense amount enter karein.");
    }
    if (!date) return alert("Expense date select karein.");
    if (description.trim().length > 1000) return alert("Description 1000 characters se zyada nahi ho sakti.");

    const session = getCloudSessionContext();
    if (!session.online || !session.businessId || !branchId) {
      setCloudStatus("error");
      return alert("Online login ya branch connection available nahi.");
    }

    if (!idempotencyKeyRef.current) {
      try {
        idempotencyKeyRef.current = createCloudIdempotencyKey();
      } catch (error) {
        return alert(error?.message || "Secure expense key generate nahi hui.");
      }
    }

    setSaving(true);
    try {
      const result = await commitExpense({
        businessId: session.businessId,
        idempotencyKey: idempotencyKeyRef.current,
        payload: {
          branch_id: branchId,
          category,
          description: description.trim(),
          amount: Number(value.toFixed(2)),
          expense_date: date,
          payment_method: paymentMethod.toLowerCase()
        }
      });
      if (!result?.success || !result?.expense_id || !result?.ledger_entry_id) {
        throw new Error("Cloud database ne expense aur ledger confirmation return nahi ki.");
      }

      try {
        await refreshExpenses();
        setCloudStatus("ready");
        idempotencyKeyRef.current = null;
      } catch (refreshError) {
        setCloudStatus("error");
        setCloudError(refreshError?.message || "Expense commit hui, history refresh fail hua.");
        throw new Error("Expense cloud mein commit ho gayi, lekin history refresh nahi hui. Dobara save karne par duplicate entry nahi banegi.");
      }

      window.dispatchEvent(new Event("expensesUpdated"));
      window.dispatchEvent(new Event("cashLedgerUpdated"));
      setDescription("");
      setAmount("");
      setDate(new Date().toISOString().slice(0, 10));
      setCategory("Shop Rent");
      setPaymentMethod("Cash");
      alert("Cloud expense save ho gayi aur cash ledger mein Money Out record ban gaya. " + money(result.amount));
    } catch (error) {
      alert("Expense confirmation nahi mili: " + (error?.message || "Unknown error") + "\nForm ko clear na karein. Retry par isi transaction key ka istemal hoga.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel">
      <h2><Wallet size={22} /> Expense Management</h2>

      <div role="status" style={{
        margin: "12px 0",
        padding: "10px 13px",
        borderRadius: 9,
        background: cloudStatus === "ready" ? "#ecfdf5" : "#fff7ed",
        color: cloudStatus === "ready" ? "#065f46" : "#9a3412",
        fontSize: 13
      }}>
        {cloudStatus === "ready"
          ? "Cloud connected • Expenses and cash ledger sync with Supabase."
          : cloudStatus === "loading"
            ? "Cloud expense history loading..."
            : "Cloud expenses unavailable • Local saving disabled. " + cloudError}
      </div>

      <div className="stat-card" style={{ margin: "20px 0" }}>
        <span>Total Cloud Expenses</span>
        <h2>{money(totalExpenses)}</h2>
        <small>{expenses.length} cloud records</small>
      </div>

      {!canCreate && <p role="alert" style={{ color: "#9a3412" }}>Aapko expense create karne ki permission nahi di gayi. Business admin se access enable karwayein.</p>}
      {canCreate && <>
      <h3>Add New Expense</h3>

      <label>Expense Category</label>
      <select value={category} onChange={e => setCategory(e.target.value)} disabled={cloudStatus !== "ready" || saving}>
        {CATEGORIES.map(item => <option key={item}>{item}</option>)}
      </select>

      <label>Description</label>
      <input
        value={description}
        onChange={e => setDescription(e.target.value)}
        placeholder="Expense details..."
        maxLength={1000}
        disabled={cloudStatus !== "ready" || saving}
      />

      <label>Amount (Rs.)</label>
      <input
        type="number"
        min="0.01"
        max="999999999999"
        step="0.01"
        value={amount}
        onChange={e => setAmount(e.target.value)}
        placeholder="Enter amount"
        disabled={cloudStatus !== "ready" || saving}
      />

      <label>Payment Method</label>
      <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} disabled={cloudStatus !== "ready" || saving}>
        {PAYMENT_METHODS.map(item => <option key={item}>{item}</option>)}
      </select>

      <label>Expense Date</label>
      <input
        type="date"
        value={date}
        onChange={e => setDate(e.target.value)}
        disabled={cloudStatus !== "ready" || saving}
      />

      <button type="button" onClick={addExpense} disabled={cloudStatus !== "ready" || saving}
        style={{ opacity: cloudStatus === "ready" && !saving ? 1 : 0.55 }}>
        <Plus size={18} /> {saving ? "Saving Cloud Expense..." : "Save Cloud Expense"}
      </button>

      <p style={{ color: "var(--text-secondary, #64748b)", fontSize: 12, marginTop: 10 }}>
        Posted expenses are financial records and cannot be edited or deleted directly. Any correction must use an audited reversal/adjustment workflow.
      </p>

      </>}
      <h3 style={{ marginTop: 30 }}>Cloud Expense History</h3>
      <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center",margin:"12px 0"}}>
        <input aria-label="Search expense history" value={historySearch} onChange={e=>setHistorySearch(e.target.value)} placeholder="Search category, description, date..." style={{flex:"1 1 220px",minWidth:0}} disabled={cloudStatus!=="ready"}/>
        <select aria-label="Filter expenses by category" value={historyCategory} onChange={e=>setHistoryCategory(e.target.value)} disabled={cloudStatus!=="ready"}>
          <option value="All">All categories</option>
          {CATEGORIES.map(item=><option key={item} value={item}>{item}</option>)}
        </select>
        <button type="button" onClick={exportVisibleExpenses} disabled={cloudStatus!=="ready"||!visibleExpenses.length}>Export Visible CSV</button>
      </div>
      {cloudStatus !== "ready" ? (
        <p>Expense history is unavailable until cloud connection is ready.</p>
      ) : expenses.length === 0 ? (
        <p>No cloud expenses recorded yet.</p>
      ) : visibleExpenses.length === 0 ? (
        <p>No expenses match the current search or category filter.</p>
      ) : (
        visibleExpenses.map(item => (
          <div key={item.id} className="sale-item" style={{
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap"
          }}>
            <div>
              <strong>{item.category}</strong>
              <p>{item.description}</p>
              <small>{item.date} • {item.paymentMethod || item.payment_method || "Payment method unavailable"}</small>
            </div>
            <strong>{money(item.amount)}</strong>
          </div>
        ))
      )}
    </div>
  );
}
