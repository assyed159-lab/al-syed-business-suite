
import React, { useState } from "react";

const demoProducts = [
  { name: "Mobile Charger", code: "CH-101", price: 1200 },
  { name: "USB Cable", code: "CB-102", price: 500 },
  { name: "Wireless Earbuds", code: "EB-103", price: 2500 },
  { name: "Power Bank", code: "PB-104", price: 3500 },
];

export default function Sales() {
  const [customer, setCustomer] = useState("Test Customer");
  const [productCode, setProductCode] = useState("CH-101");
  const [quantity, setQuantity] = useState(1);
  const [items, setItems] = useState([]);
  const [discount, setDiscount] = useState(0);
  const [payment, setPayment] = useState(0);
  const [lastSale, setLastSale] = useState(null);

  const selectedProduct = demoProducts.find(
    (p) => p.code === productCode
  );

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  const total = Math.max(0, subtotal - Number(discount || 0));
  const remaining = Math.max(0, total - Number(payment || 0));
  const change = Math.max(0, Number(payment || 0) - total);

  function addProduct() {
    if (!selectedProduct || Number(quantity) < 1) {
      alert("Please select a product and valid quantity.");
      return;
    }

    setItems((old) => [
      ...old,
      {
        ...selectedProduct,
        quantity: Number(quantity),
      },
    ]);
    setQuantity(1);
  }

  function removeItem(index) {
    setItems((old) => old.filter((_, i) => i !== index));
  }

  function saveSale() {
    if (!customer.trim()) {
      alert("Please enter customer name.");
      return;
    }

    if (items.length === 0) {
      alert("Please add at least one product.");
      return;
    }

    const sale = {
      id: "INV-" + Date.now(),
      customer,
      items,
      subtotal,
      discount: Number(discount || 0),
      total,
      payment: Number(payment || 0),
      remaining,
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
    alert("Sale saved successfully! Invoice: " + sale.id);

    setItems([]);
    setDiscount(0);
    setPayment(0);
    setCustomer("");
  }

  function printInvoice() {
    if (!lastSale) {
      alert("Please save a sale first.");
      return;
    }

    const invoiceWindow = window.open("", "_blank");
    if (!invoiceWindow) {
      alert("Please allow pop-ups to print the invoice.");
      return;
    }

    invoiceWindow.document.write(`
      <html>
      <head>
        <title>${lastSale.id}</title>
        <style>
          body { font-family: Arial; padding: 30px; }
          h1 { color: #172554; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th, td { border: 1px solid #ccc; padding: 10px; text-align: left; }
          .total { font-size: 20px; font-weight: bold; }
        </style>
      </head>
      <body>
        <h1>Al Syed Business Suite</h1>
        <h2>Sales Invoice</h2>
        <p>Invoice: ${lastSale.id}</p>
        <p>Customer: ${lastSale.customer}</p>
        <p>Date: ${lastSale.date}</p>
        <table>
          <tr><th>Product</th><th>Code</th><th>Qty</th><th>Price</th><th>Total</th></tr>
          ${lastSale.items.map(item => `
            <tr>
              <td>${item.name}</td>
              <td>${item.code}</td>
              <td>${item.quantity}</td>
              <td>Rs. ${item.price}</td>
              <td>Rs. ${item.price * item.quantity}</td>
            </tr>
          `).join("")}
        </table>
        <p>Subtotal: Rs. ${lastSale.subtotal}</p>
        <p>Discount: Rs. ${lastSale.discount}</p>
        <p class="total">Total: Rs. ${lastSale.total}</p>
        <p>Payment Received: Rs. ${lastSale.payment}</p>
        <p>Remaining: Rs. ${lastSale.remaining}</p>
        <script>window.onload = () => window.print();</script>
      </body>
      </html>
    `);
    invoiceWindow.document.close();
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

      <h3>Add Product</h3>

      <label>Product Name / Item Code</label>
      <select
        value={productCode}
        onChange={(e) => setProductCode(e.target.value)}
      >
        {demoProducts.map((p) => (
          <option key={p.code} value={p.code}>
            {p.name} - {p.code}
          </option>
        ))}
      </select>

      <p><b>Sale Price:</b> Rs. {selectedProduct?.price || 0}</p>

      <label>Quantity</label>
      <input
        type="number"
        min="1"
        value={quantity}
        onChange={(e) => setQuantity(e.target.value)}
      />

      <button onClick={addProduct}>+ Add Product</button>

      <h3>Sale Items</h3>

      {items.length === 0 ? (
        <p>No products added yet.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Code</th>
                <th>Price</th>
                <th>Qty</th>
                <th>Total</th>
                <th>Remove</th>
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
                    <button onClick={() => removeItem(index)}>X</button>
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

      <p><b>Remaining:</b> Rs. {remaining.toLocaleString()}</p>
      <p><b>Change:</b> Rs. {change.toLocaleString()}</p>

      <button onClick={saveSale}>Save Sale</button>

      {lastSale && (
        <div style={{ marginTop: 20 }}>
          <p>Last saved invoice: <b>{lastSale.id}</b></p>
          <button onClick={printInvoice}>Print Invoice</button>
        </div>
      )}
    </div>
  );
}
