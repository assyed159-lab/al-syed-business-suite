
import React, { useState } from "react";
import { getData, saveData } from "./storage.js";

export default function Purchases() {
  const [products, setProducts] = useState(() =>
    getData("products", [])
  );
  const [purchases, setPurchases] = useState(() =>
    getData("purchases", [])
  );

  const [supplier, setSupplier] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [paid, setPaid] = useState("");
  const [selectedProduct, setSelectedProduct] = useState("");
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState("");
  const [cart, setCart] = useState([]);

  const total = cart.reduce(
    (sum, item) => sum + item.qty * item.purchasePrice,
    0
  );
  const paidAmount = Math.max(0, Number(paid) || 0);
  const balance = Math.max(0, total - paidAmount);

  const addItem = () => {
    const product = products.find(
      (p) => String(p.id ?? p.code ?? p.name) === selectedProduct
    );

    if (!product) {
      alert("Please select a product.");
      return;
    }

    const quantity = Number(qty);
    const purchasePrice = Number(price);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      alert("Enter a valid quantity.");
      return;
    }

    if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
      alert("Enter a valid purchase price.");
      return;
    }

    setCart((old) => {
      const existing = old.find(
        (item) => item.productKey === selectedProduct
      );

      if (existing) {
        return old.map((item) =>
          item.productKey === selectedProduct
            ? { ...item, qty: item.qty + quantity, purchasePrice }
            : item
        );
      }

      return [
        ...old,
        {
          productKey: selectedProduct,
          productId: product.id,
          productName: product.name,
          code: product.code || "",
          qty: quantity,
          purchasePrice,
        },
      ];
    });

    setQty(1);
    setPrice("");
  };

  const removeItem = (index) => {
    setCart((old) => old.filter((_, i) => i !== index));
  };

  const savePurchase = () => {
    if (!supplier.trim()) {
      alert("Please enter supplier name.");
      return;
    }

    if (cart.length === 0) {
      alert("Please add at least one product.");
      return;
    }

    if (paidAmount > total) {
      alert("Paid amount cannot be greater than total.");
      return;
    }

    const updatedProducts = products.map((product) => {
      const item = cart.find(
        (cartItem) =>
          (cartItem.productId != null &&
            product.id === cartItem.productId) ||
          (cartItem.productId == null &&
            String(product.id ?? product.code ?? product.name) ===
              cartItem.productKey)
      );

      if (!item) return product;

      const currentQty = Number(
        product.quantity ?? product.stock ?? product.qty ?? 0
      );

      return {
        ...product,
        quantity: currentQty + item.qty,
      };
    });

    const purchase = {
      id: Date.now(),
      supplier: supplier.trim(),
      phone,
      address,
      invoiceNo: invoiceNo.trim(),
      date: purchaseDate,
      items: cart,
      total,
      paid: paidAmount,
      remaining: balance,
      createdAt: new Date().toISOString(),
    };

    const updatedPurchases = [purchase, ...purchases];

    saveData("products", updatedProducts);
    saveData("purchases", updatedPurchases);

    setProducts(updatedProducts);
    setPurchases(updatedPurchases);

    window.dispatchEvent(new Event("purchaseUpdated"));

    alert("Purchase saved and stock updated successfully!");

    setSupplier("");
    setPhone("");
    setAddress("");
    setInvoiceNo("");
    setPaid("");
    setCart([]);
    setSelectedProduct("");
    setQty(1);
    setPrice("");
  };

  const money = (value) =>
    "Rs. " + Number(value || 0).toLocaleString("en-PK");

  return (
    <div style={{ padding: 20 }}>
      <div className="panel" style={{ padding: 20, marginBottom: 20 }}>
        <h2>Purchase Management</h2>
        <p>Record supplier purchases and automatically update stock.</p>

        <h3>Supplier Details</h3>
        <div style={gridStyle}>
          <Field label="Supplier Name">
            <input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Supplier name" />
          </Field>
          <Field label="Supplier Phone">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" />
          </Field>
          <Field label="Supplier Address">
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Address" />
          </Field>
          <Field label="Supplier Invoice Number">
            <input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="Invoice number" />
          </Field>
          <Field label="Purchase Date">
            <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
          </Field>
        </div>

        <hr />

        <h3>Add Purchase Items</h3>
        <div style={gridStyle}>
          <Field label="Select Product">
            <select
              value={selectedProduct}
              onChange={(e) => {
                setSelectedProduct(e.target.value);
                const p = products.find(
                  (x) => String(x.id ?? x.code ?? x.name) === e.target.value
                );
                setPrice(p?.purchasePrice ?? p?.purchase_price ?? "");
              }}
            >
              <option value="">Choose product</option>
              {products.map((p, i) => (
                <option
                  key={p.id ?? p.code ?? i}
                  value={String(p.id ?? p.code ?? p.name)}
                >
                  {p.name} {p.code ? `(${p.code})` : ""}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Quantity">
            <input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>

          <Field label="Purchase Price">
            <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price per item" />
          </Field>
        </div>

        <button type="button" onClick={addItem} style={buttonStyle}>
          + Add Item
        </button>

        <h3>Purchase Items</h3>
        <div style={{ overflowX: "auto" }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th>Product</th>
                <th>Code</th>
                <th>Qty</th>
                <th>Purchase Price</th>
                <th>Total</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {cart.map((item, index) => (
                <tr key={index}>
                  <td>{item.productName}</td>
                  <td>{item.code}</td>
                  <td>{item.qty}</td>
                  <td>{money(item.purchasePrice)}</td>
                  <td>{money(item.qty * item.purchasePrice)}</td>
                  <td>
                    <button type="button" onClick={() => removeItem(index)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
              {cart.length === 0 && (
                <tr><td colSpan="6">No purchase items added yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <hr />

        <div style={{ maxWidth: 350, marginLeft: "auto" }}>
          <h3>Total: {money(total)}</h3>
          <Field label="Amount Paid">
            <input type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="Amount paid" />
          </Field>
          <h3>Remaining Balance: {money(balance)}</h3>
          <button type="button" onClick={savePurchase} style={buttonStyle}>
            Save Purchase & Update Stock
          </button>
        </div>
      </div>

      <div className="panel" style={{ padding: 20 }}>
        <h2>Purchase History</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Invoice</th>
                <th>Supplier</th>
                <th>Items</th>
                <th>Total</th>
                <th>Paid</th>
                <th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td>{p.date}</td>
                  <td>{p.invoiceNo || "-"}</td>
                  <td>{p.supplier}</td>
                  <td>{p.items?.length || 0}</td>
                  <td>{money(p.total)}</td>
                  <td>{money(p.paid)}</td>
                  <td>{money(p.remaining)}</td>
                </tr>
              ))}
              {purchases.length === 0 && (
                <tr><td colSpan="7">No purchases recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span>{label}</span>
      {children}
    </label>
  );
}

const gridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
  gap: 14,
  marginBottom: 16,
};

const buttonStyle = {
  padding: "10px 16px",
  margin: "8px 0",
  cursor: "pointer",
  borderRadius: 6,
};

const tableStyle = {
  width: "100%",
  borderCollapse: "collapse",
  textAlign: "left",
};

