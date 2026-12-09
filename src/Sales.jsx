
import React, { useState } from "react";
import { ShoppingCart, Plus, Trash2, Receipt, Search } from "lucide-react";

const products = [
  { name: "Mobile Charger", code: "CH-101", price: 1200 },
  { name: "USB Cable", code: "CB-102", price: 500 },
  { name: "Wireless Earbuds", code: "EB-103", price: 2500 },
  { name: "Power Bank", code: "PB-104", price: 3500 },
  { name: "Bluetooth Speaker", code: "BS-105", price: 2800 },
  { name: "Mobile Handsfree", code: "HF-106", price: 800 },
];

export default function Sales() {
  const [customer, setCustomer] = useState("");
  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [received, setReceived] = useState(0);
  const [items, setItems] = useState([]);

  const filtered = products.filter(p =>
    (p.name + " " + p.code).toLowerCase().includes(search.toLowerCase())
  );

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity, 0
  );
  const total = Math.max(0, subtotal - Number(discount || 0));
  const remaining = Math.max(0, total - Number(received || 0));
  const change = Math.max(0, Number(received || 0) - total);

  function addItem(product) {
    const qty = Number(quantity);
    if (!qty || qty < 1) {
      alert("Valid quantity enter karein.");
      return;
    }

    setItems(old => [
      ...old,
      { ...product, id: Date.now() + Math.random(), quantity: qty }
    ]);
    setQuantity(1);
  }

  function removeItem(id) {
    setItems(old => old.filter(item => item.id !== id));
  }

  function saveSale() {
    if (!items.length) {
      alert("Pehle product select karein.");
      return;
    }

    const sale = {
      id: "INV-" + Date.now(),
      customer,
      items,
      subtotal,
      discount: Number(discount || 0),
      total,
      received: Number(received || 0),
      remaining,
      change,
      date: new Date().toLocaleString()
    };

    const oldSales = JSON.parse(
      localStorage.getItem("alsyed_suite_sales") || "[]"
    );

    localStorage.setItem(
      "alsyed_suite_sales",
      JSON.stringify([...oldSales, sale])
    );

    alert("Sale successfully saved! " + sale.id);
    setCustomer("");
    setItems([]);
    setDiscount(0);
    setReceived(0);
    setSearch("");
  }

  return (
    <div className="panel">
      <h2><ShoppingCart size={22} /> New Sale / POS</h2>

      <label>Customer Name</label>
      <input
        value={customer}
        onChange={e => setCustomer(e.target.value)}
        placeholder="Customer name"
      />

      <h3>Product List</h3>

      <div style={{ position: "relative", marginBottom: 15 }}>
        <Search size={18} style={{
          position: "absolute", left: 12, top: 13
        }} />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search product name or item code..."
          style={{ paddingLeft: 38, width: "100%", boxSizing: "border-box" }}
        />
      </div>

      <label>Quantity for next product</label>
      <input
        type="number"
        min="1"
        value={quantity}
        onChange={e => setQuantity(e.target.value)}
      />

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))",
        gap: 12,
        margin: "16px 0"
      }}>
        {filtered.map(p => (
          <button
            type="button"
            key={p.code}
            onClick={() => addItem(p)}
            style={{
              display: "block",
              padding: 16,
              border: "1px solid #d5dbea",
              borderRadius: 10,
              background: "#fff",
              color: "#172554",
              textAlign: "left",
              cursor: "pointer"
            }}
          >
            <strong>{p.name}</strong>
            <p style={{ margin: "8px 0" }}>Code: {p.code}</p>
            <p style={{ margin: "8px 0" }}>
              Rs. {p.price.toLocaleString()}
            </p>
            <strong><Plus size={15} /> Add to Sale</strong>
          </button>
        ))}
      </div>

      {filtered.length === 0 && <p>No product found.</p>}

      <h3>Sale Items</h3>

      {items.length === 0 ? (
        <p>No products added yet.</p>
      ) : items.map(item => (
        <div key={item.id} className="sale-item">
          <span>{item.name} × {item.quantity}</span>
          <strong>Rs. {(item.price * item.quantity).toLocaleString()}</strong>
          <button type="button" onClick={() => removeItem(item.id)}>
            <Trash2 size={16} />
          </button>
        </div>
      ))}

      <div className="sales-summary">
        <p>Subtotal: Rs. {subtotal.toLocaleString()}</p>

        <label>Discount (Rs.)</label>
        <input
          type="number"
          min="0"
          value={discount}
          onChange={e => setDiscount(e.target.value)}
        />

        <h3>Total: Rs. {total.toLocaleString()}</h3>

        <label>Payment Received (Rs.)</label>
        <input
          type="number"
          min="0"
          value={received}
          onChange={e => setReceived(e.target.value)}
        />

        <p>Remaining: Rs. {remaining.toLocaleString()}</p>
        <p>Change: Rs. {change.toLocaleString()}</p>

        <button type="button" onClick={saveSale}>
          <Receipt size={18} /> Save Sale
        </button>
      </div>
    </div>
  );
}
