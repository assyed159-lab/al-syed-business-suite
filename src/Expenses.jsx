
import React, { useState } from "react";
import { Wallet, Plus, Trash2 } from "lucide-react";
import { getData, saveData } from "./storage.js";

export default function Expenses() {
  const [expenses, setExpenses] = useState(
    () => getData("expenses", [])
  );

  const [category, setCategory] = useState("Shop Rent");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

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

    const expense = {
      id: "EXP-" + Date.now(),
      category,
      description: description.trim(),
      amount: value,
      date,
      createdAt: new Date().toISOString()
    };

    const updated = [expense, ...expenses];

    saveData("expenses", updated);
    setExpenses(updated);

    setDescription("");
    setAmount("");

    alert("Expense successfully saved!");
  }

  function deleteExpense(id) {
    if (!window.confirm("Kya aap ye expense delete karna chahte hain?")) {
      return;
    }

    const updated = expenses.filter(item => item.id !== id);

    saveData("expenses", updated);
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

      <h3>Add New Expense</h3>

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

      <button type="button" onClick={addExpense}>
        <Plus size={18} /> Save Expense
      </button>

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

            <button
              type="button"
              onClick={() => deleteExpense(item.id)}
              title="Delete expense"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))
      )}
    </div>
  );
}
