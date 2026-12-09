
import React, { useState } from "react";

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
  const [items, setItems] = useState([]);
  const [discount, setDiscount] = useState(0);
  const [payment, setPayment] = useState(0);
  const [lastSale, setLastSale] = useState(null);

  const filteredProducts = products.filter((p) =>
    (p.name + " " + p.code).toLowerCase().includes(search.toLowerCase())
  );

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity, 0
  );

  const total = Math.max(0, subtotal - Number(discount || 0));
  const received = Number(payment || 0);
  const remaining = Math.max(0, total - received);
  const change = Math.max(0, received - total);

  function addProduct(product) {
    const qty = Number(quantity);
    if (!qty || qty < 1) {
      alert("Enter a valid quantity");
      return;
    }

    setItems((old) => [
      ...old,
      { ...product, quantity: qty }
    ]);
    setQuantity(1);
  }

  function removeProduct(index) {
    setItems((old) => old.filter((_, i) => i !== index));
  }

  function saveSale() {
    if (!customer.trim()) {
      alert("Please enter customer name");
      return;
    }
    if (items.length === 0) {
      alert("Please add a product first");
      return;
    }

    const sale = {
      id: "INV-" + Date.now(),
      customer,
      items,
      subtotal,
      discount: Number(discount || 0),
      total,
      payment: received,
      remaining,
      change,
      date: new Date().toLocaleString(),
    };

    const oldSales = JSON.parse(
      localStorage.getItem("alsyed_suite_sales") || "[]"
    );

    localStorage.setItem(
      "alsyed_suite_sales",
      JSON.stringify([...oldSales, sale])
    );

    setLastSale(sale);
    alert("Sale saved! Invoice: " + sale.id);

    setCustomer("");
    setSearch("");
    setItems([]);
    setDiscount(0);
    setPayment(0);
  }

  function printInvoice() {
    if (!lastSale) return;

    const w = window.open("", "_blank");
    if (!w) {
      alert("Please allow pop-ups to print invoice");
      return;
    }

    w.document.write(`
      <html><head><title>${lastSale.id}</title>
      <style>
        body{font-family:Arial;padding:30px}
        h1{color:#172554}
        table{width:100%;border-collapse:collapse;margin-top:20px}
        th,td{border:1px solid #ccc;padding:10px;text-align:left}
      </style></head><body>
      <h1>Al Syed Business Suite</h1>
      <h2>Sales Invoice</h2>
      <p>Invoice: ${lastSale.id}</p>
      <p>Customer: ${lastSale.customer}</p>
      <p>Date: ${lastSale.date}</p>
      <table>
      <tr><th>Product</th><th>Code</th><th>Qty</th><th>Price</th><th>Total</th></tr>
      ${lastSale.items.map(i => `
        <tr><td>${i.name}</td><td>${i.code}</td>
        <td>${i.quantity}</td><td>Rs. ${i.price}</td>
        <td>Rs. ${i.price * i.quantity}</td></tr>
      `).join("")}
      </table>
      <p>Subtotal: Rs. ${lastSale.subtotal}</p>
      <p>Discount: Rs. ${lastSale.discount}</p>
      <h3>Total: Rs. ${lastSale.total}</h3>
      <p>Payment: Rs. ${lastSale.payment}</p>
      <p>Remaining: Rs. ${lastSale.remaining}</p>
      <script>window.onload=()=>window.print();</script>
      </body></html>
    `);
    w.document.close();
  }

  return (
    <div className="sales-page">
      <h2>New Sale / POS</h2>

      <label>Customer Name</label>
      <input
        value={customer}
        onChange={(e) => setCustomer(e.target.value)}
        placeholder="Enter customer name"
      />

      <h3>Product List</h3>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search product name or item code..."
      />

      <label>Quantity</label>
      <input
        type="number"
        min="1"
        value={quantity}
        onChange={(e) => setQuantity(e.target.value)}
      />

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
        gap: "12px",
        margin: "15px 0"
      }}>
        {filteredProducts.map((p) => (
          <button
            type="button"
            key={p.code}
            onClick={() => addProduct(p)}
            style={{
              padding: "16px",
              textAlign: "left",
              border: "1px solid #d5dbea",
              borderRadius: "10px",
              background: "#fff",
              color: "#172554",
              cursor: "pointer"
            }}
          >
            <strong>{p.name}</strong>
            <div>Code: {p.code}</div>
            <div>Price: Rs. {p.price.toLocaleString()}</div>
            <b>+ Add to Sale</b>
          </button>
        ))}
      </div>

      {filteredProducts.length === 0 && <p>No matching products found.</p>}

      <h3>Sale Items</h3>
      {items.length === 0 ? (
        <p>No products added yet.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Product</th><th>Code</th><th>Price</th>
                <th>Qty</th><th>Total</th><th>Remove</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={index}>
                  <td>{item.name}</td>
                  <td>{item.code}</td>
                  <td>Rs. {item.price}</td>
                  <td>{item.quantity}</td>
                  <td>Rs. {item.price * item.quantity}</td>
                  <td>
                    <button type="button" onClick={() => removeProduct(index)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Subtotal: Rs. {subtotal.toLocaleString()}</h3>

      <label>Discount (Rs.)</label>
      <input
        type="number"
        min="0"
        value={discount}
        onChange={(e) => setDiscount(e.target.value)}
      />

      <h2>Total: Rs. {total.toLocaleString()}</h2>

      <label>Payment Received (Rs.)</label>
      <input
        type="number"
        min="0"
        value={payment}
        onChange={(e) => setPayment(e.target.value)}
      />

      <p>Remaining: Rs. {remaining.toLocaleString()}</p>
      <p>Change: Rs. {change.toLocaleString()}</p>

      <button type="button" onClick={saveSale}>Save Sale</button>

      {lastSale && (
        <div style={{ marginTop: 20 }}>
          <p>Last Invoice: {lastSale.id}</p>
          <button type="button" onClick={printInvoice}>
            Print Invoice
          </button>
        </div>
      )}
    </div>
  );
}
