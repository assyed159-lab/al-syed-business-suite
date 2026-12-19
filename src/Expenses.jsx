
import React, { useEffect, useState } from "react";
import { Wallet, Plus, Trash2, Pencil, X } from "lucide-react";
import { getBranchData, saveBranchData } from "./storage.js";

export default function Expenses({ branchId = "", branchIsDefault = false }) {
  const [expenses, setExpenses] = useState(
    () => getBranchData("expenses", branchId, [], branchIsDefault)
  );

  useEffect(() => {
    setExpenses(getBranchData("expenses", branchId, [], branchIsDefault));
    // Never carry an unfinished expense draft into another branch.
    setEditingId(null);
    setCategory("Shop Rent");
    setDescription("");
    setAmount("");
    setDate(new Date().toISOString().slice(0, 10));
  }, [branchId, branchIsDefault]);

  const [category, setCategory] = useState("Shop Rent");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [editingId, setEditingId] = useState(null);

  const totalExpenses = expenses.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );

  function addExpense() {
    const value = Number(amount);

    if (!description.trim()) {
      alert("Expense description enter karein.");
      return;
    }

    if (!Number.isFinite(value) || value <= 0) {
      alert("Valid expense amount enter karein.");
      return;
    }

    if (!date) {
      alert("Expense date select karein.");
      return;
    }

    const latestExpenses = getBranchData("expenses", branchId, [], branchIsDefault);
    const existing = editingId
      ? latestExpenses.find(item => String(item.id) === String(editingId))
      : null;
    if (editingId && !existing) {
      alert("Yeh expense record ab available nahi. History refresh karke dobara check karein.");
      setExpenses(latestExpenses);
      setEditingId(null);
      return;
    }

    const now = new Date().toISOString();
    const expense = {
      id: editingId || "EXP-" + Date.now(),
      category,
      description: description.trim(),
      amount: value,
      date,
      createdAt: existing?.createdAt || now,
      updatedAt: editingId ? now : null
    };

    const updated = editingId
      ? latestExpenses.map(item => String(item.id) === String(editingId) ? expense : item)
      : [expense, ...latestExpenses];

    if (!saveBranchData("expenses", branchId, updated)) {
      alert("Expense save nahi ho saka. Storage space ya browser permissions check karein; record unchanged rakha gaya hai.");
      return;
    }
    setExpenses(updated);

    setDescription("");
    setAmount("");
    setEditingId(null);

    alert(editingId ? "Expense successfully updated!" : "Expense successfully saved!");
  }

  function editExpense(item) {
    setEditingId(item.id);
    setCategory(item.category || "Other");
    setDescription(item.description || "");
    setAmount(String(item.amount ?? ""));
    setDate(item.date || new Date().toISOString().slice(0, 10));
  }

  function cancelEdit() {
    setEditingId(null);
    setCategory("Shop Rent");
    setDescription("");
    setAmount("");
    setDate(new Date().toISOString().slice(0, 10));
  }

  function deleteExpense(id) {
    if (!window.confirm("Kya aap ye expense delete karna chahte hain?")) {
      return;
    }

    const latestExpenses = getBranchData("expenses", branchId, [], branchIsDefault);
    const updated = latestExpenses.filter(item => String(item.id) !== String(id));

    if (updated.length === latestExpenses.length) {
      setExpenses(latestExpenses);
      alert("Expense record pehle hi remove ho chuka hai.");
      return;
    }
    if (!saveBranchData("expenses", branchId, updated)) {
      alert("Expense delete nahi ho saka. Record unchanged rakha gaya hai.");
      return;
    }
    setExpenses(updated);
  }

  return (
    <div className="panel">
      <h2>
        <Wallet size={22} /> Expense Management
      </h2>

      <div className="stat-card" style={{ margin: "20px 0" }}>
        <span>Total Expenses</span>
        <h2>
          Rs. {totalExpenses.toLocaleString()}
        </h2>
      </div>

      <h3>{editingId ? "Edit Expense" : "Add New Expense"}</h3>

      <label>Expense Category</label>
      <select
        value={category}
        onChange={e => setCategory(e.target.value)}
      >
        <option>Shop Rent</option>
        <option>Electricity Bill</option>
        <option>Water Bill</option>
        <option>Internet Bill</option>
        <option>Salary</option>
        <option>Transport</option>
        <option>Packaging</option>
        <option>Marketing</option>
        <option>Maintenance</option>
        <option>Other</option>
      </select>

      <label>Description</label>
      <input
        value={description}
        onChange={e => setDescription(e.target.value)}
        placeholder="Expense details..."
      />

      <label>Amount (Rs.)</label>
      <input
        type="number"
        min="0"
        value={amount}
        onChange={e => setAmount(e.target.value)}
        placeholder="Enter amount"
      />

      <label>Expense Date</label>
      <input
        type="date"
        value={date}
        onChange={e => setDate(e.target.value)}
      />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={addExpense}>
          {editingId ? <Pencil size={18} /> : <Plus size={18} />}
          {editingId ? "Update Expense" : "Save Expense"}
        </button>
        {editingId && (
          <button type="button" onClick={cancelEdit}>
            <X size={18} /> Cancel Edit
          </button>
        )}
      </div>

      <h3 style={{ marginTop: 30 }}>Expense History</h3>

      {expenses.length === 0 ? (
        <p>No expenses recorded yet.</p>
      ) : (
        expenses.map(item => (
          <div
            key={item.id}
            className="sale-item"
            style={{
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap"
            }}
          >
            <div>
              <strong>{item.category}</strong>
              <p>{item.description}</p>
              <small>{item.date}</small>
            </div>

            <strong>
              Rs. {Number(item.amount).toLocaleString()}
            </strong>

            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                onClick={() => editExpense(item)}
                title="Edit expense"
              >
                <Pencil size={16} />
              </button>
              <button
                type="button"
                onClick={() => deleteExpense(item.id)}
                title="Delete expense"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
