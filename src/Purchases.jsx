
import React, { useState } from "react";
import { getData, saveData } from "./storage.js";

export default function Purchases() {
  const [products, setProducts] = useState(() => getData("products", []));
  const [purchases, setPurchases] = useState(() => getData("purchases", []));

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
    (sum, item) => sum + item.qty * item.purchasePrice, 0
  );
  const paidAmount = Math.max(0, Number(paid) || 0);
  const balance = Math.max(0, total - paidAmount);

  const money = (value) =>
    "Rs. " + Number(value || 0).toLocaleString("en-PK");

  const addItem = () => {
    const product = products.find(
      (p) => String(p.id ?? p.code ?? p.name) === selectedProduct
    );

    if (!product) return alert("Please select a product.");

    const quantity = Number(qty);
    const purchasePrice = Number(price);

    if (!Number.isFinite(quantity) || quantity <= 0)
      return alert("Enter a valid quantity.");

    if (!Number.isFinite(purchasePrice) || purchasePrice < 0)
      return alert("Enter a valid purchase price.");

    setCart((old) => {
      const existing = old.find((item) => item.productKey === selectedProduct);

      if (existing) {
        return old.map((item) =>
          item.productKey === selectedProduct
            ? { ...item, qty: item.qty + quantity, purchasePrice }
            : item
        );
      }

      return [...old, {
        productKey: selectedProduct,
        productId: product.id,
        productName: product.name,
        code: product.code || "",
        qty: quantity,
        purchasePrice,
      }];
    });

    setQty(1);
    setPrice("");
    setSelectedProduct("");
  };

  const removeItem = (index) => {
    setCart((old) => old.filter((_, i) => i !== index));
  };

  const savePurchase = () => {
    if (!supplier.trim()) return alert("Please enter supplier name.");
    if (!cart.length) return alert("Please add at least one product.");
    if (paidAmount > total) return alert("Paid amount cannot be greater than total.");

    const updatedProducts = products.map((product) => {
      const item = cart.find(
        (cartItem) =>
          (cartItem.productId != null && product.id === cartItem.productId) ||
          (cartItem.productId == null &&
            String(product.id ?? product.code ?? product.name) === cartItem.productKey)
      );

      if (!item) return product;

      const currentQty = Number(
        product.quantity ?? product.stock ?? product.qty ?? 0
      );

      return { ...product, quantity: currentQty + item.qty };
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

  return (
    <div className="purchase-page">
      <style>{`
        .purchase-page {
          color: #17243a;
          padding: 4px;
          --pgold: #c6a15b;
          --pnavy: #14243d;
          --pborder: #e7ebf2;
        }
        .purchase-page * { box-sizing: border-box; }
        .purchase-heading {
          display:flex; justify-content:space-between; align-items:center;
          gap:15px; margin-bottom:22px;
        }
        .purchase-heading h2 { font-size:23px; font-weight:800; margin:0; }
        .purchase-heading p { color:#7d899c; font-size:12px; margin-top:7px; }
        .purchase-tag {
          background:#f8f0df; color:#94702f; padding:9px 13px;
          border-radius:30px; font-size:11px; font-weight:800;
          white-space:nowrap;
        }
        .purchase-card {
          background:white; border:1px solid var(--pborder);
          border-radius:17px; padding:23px; margin-bottom:22px;
          box-shadow:0 7px 24px rgba(20,33,58,.045);
        }
        .purchase-section-title {
          display:flex; align-items:center; gap:10px;
          font-size:15px; font-weight:800; margin:0 0 17px;
          color:#172943;
        }
        .purchase-section-title span {
          display:grid; place-items:center; width:31px; height:31px;
          background:#f8f0df; color:#987638; border-radius:9px;
          font-size:14px;
        }
        .purchase-grid {
          display:grid; grid-template-columns:repeat(2,minmax(0,1fr));
          gap:15px;
        }
        .purchase-field { display:flex; flex-direction:column; gap:7px; min-width:0; }
        .purchase-field label {
          margin:0; color:#526178; font-size:11px; font-weight:750;
        }
        .purchase-field input, .purchase-field select {
          width:100%; min-width:0; height:44px; border:1px solid #dfe5ee;
          border-radius:10px; padding:0 13px; background:#fff;
          color:#17243a; font-size:12px; outline:none;
        }
        .purchase-field input:focus, .purchase-field select:focus {
          border-color:var(--pgold); box-shadow:0 0 0 3px #c6a15b20;
        }
        .purchase-divider { border:0; border-top:1px solid #edf0f5; margin:23px 0; }
        .purchase-product-grid {
          display:grid; grid-template-columns:2fr 1fr 1fr;
          gap:14px; align-items:end;
        }
        .purchase-btn {
          display:inline-flex; align-items:center; justify-content:center;
          gap:8px; min-height:42px; padding:0 17px; border:0;
          border-radius:10px; font-size:12px; font-weight:800;
          cursor:pointer; transition:.2s ease;
        }
        .purchase-btn:hover { transform:translateY(-2px); }
        .purchase-btn-primary {
          background:linear-gradient(120deg,#172943,#344c69);
          color:white; box-shadow:0 5px 13px #17294320;
        }
        .purchase-btn-primary:hover { background:linear-gradient(120deg,#a77e35,#d6b36a); color:#14213a; }
        .purchase-btn-gold {
          width:100%; min-height:49px;
          background:linear-gradient(120deg,#b18a45,#dfc17f);
          color:#17243a; font-size:13px;
          box-shadow:0 5px 14px #c6a15b30;
        }
        .purchase-btn-remove {
          background:#fff0f0; color:#c3434d;
          border:1px solid #f4dada; min-height:33px;
          padding:0 10px; font-size:11px;
        }
        .purchase-table-wrap { width:100%; overflow-x:auto; border:1px solid var(--pborder); border-radius:12px; }
        .purchase-table { width:100%; min-width:650px; border-collapse:collapse; }
        .purchase-table th {
          background:#f5f7fa; color:#58677e; padding:14px 13px;
          font-size:10px; font-weight:800; text-align:left;
          text-transform:uppercase; letter-spacing:.4px;
        }
        .purchase-table td {
          padding:14px 13px; border-top:1px solid #edf0f5;
          font-size:12px; color:#43516a;
        }
        .purchase-table tbody tr:hover { background:#fcfaf5; }
        .purchase-empty { text-align:center!important; padding:28px!important; color:#929bad!important; }
        .purchase-summary {
          width:100%; max-width:390px; margin:22px 0 0 auto;
          padding:20px; background:#f8f9fc; border:1px solid var(--pborder);
          border-radius:14px;
        }
        .purchase-summary-row {
          display:flex; justify-content:space-between; gap:12px;
          margin-bottom:13px; font-size:12px; color:#66738a;
        }
        .purchase-summary-total {
          display:flex; justify-content:space-between; align-items:center;
          padding-bottom:14px; margin-bottom:14px;
          border-bottom:1px solid #e3e8f0; color:#172943;
          font-size:15px; font-weight:800;
        }
        .purchase-balance {
          display:flex; justify-content:space-between; gap:10px;
          margin:15px 0; padding:12px; border-radius:9px;
          background:#fff4df; color:#8b682e; font-size:12px; font-weight:800;
        }
        .purchase-history-heading {
          display:flex; align-items:center; justify-content:space-between;
          margin-bottom:17px;
        }
        .purchase-history-heading h2 { font-size:17px; margin:0; }
        .purchase-count {
          padding:6px 10px; border-radius:20px; background:#eef2f7;
          color:#526178; font-size:10px; font-weight:800;
        }
        @media(max-width:700px) {
          .purchase-page { padding:0; }
          .purchase-card { padding:16px; border-radius:13px; }
          .purchase-heading { align-items:flex-start; flex-direction:column; }
          .purchase-heading h2 { font-size:20px; }
          .purchase-grid { grid-template-columns:1fr; gap:12px; }
          .purchase-product-grid { grid-template-columns:1fr; }
          .purchase-summary { max-width:100%; }
        }
      `}</style>

      <div className="purchase-heading">
        <div>
          <h2>Purchase Management</h2>
          <p>Manage supplier purchases, payments and inventory stock.</p>
        </div>
        <span className="purchase-tag">AL SYED BUSINESS SUITE</span>
      </div>

      <div className="purchase-card">
        <h3 className="purchase-section-title">
          <span>01</span> Supplier Details
        </h3>

        <div className="purchase-grid">
          <Field label="Supplier Name" value={supplier} onChange={setSupplier} placeholder="Enter supplier name" />
          <Field label="Supplier Phone" value={phone} onChange={setPhone} placeholder="Enter phone number" />
          <Field label="Supplier Address" value={address} onChange={setAddress} placeholder="Enter supplier address" />
          <Field label="Supplier Invoice Number" value={invoiceNo} onChange={setInvoiceNo} placeholder="Enter invoice number" />
          <Field label="Purchase Date" type="date" value={purchaseDate} onChange={setPurchaseDate} />
        </div>

        <hr className="purchase-divider" />

        <h3 className="purchase-section-title">
          <span>02</span> Add Purchase Items
        </h3>

        <div className="purchase-product-grid">
          <div className="purchase-field">
            <label>Select Product</label>
            <select
              value={selectedProduct}
              onChange={(e) => {
                const value = e.target.value;
                setSelectedProduct(value);
                const p = products.find(
                  (x) => String(x.id ?? x.code ?? x.name) === value
                );
                setPrice(p?.purchasePrice ?? p?.purchase_price ?? "");
              }}
            >
              <option value="">Choose product</option>
              {products.map((p, i) => (
                <option key={p.id ?? p.code ?? i} value={String(p.id ?? p.code ?? p.name)}>
                  {p.name} {p.code ? `(${p.code})` : ""}
                </option>
              ))}
            </select>
          </div>
          <Field label="Quantity" type="number" min="1" value={qty} onChange={setQty} />
          <Field label="Purchase Price" type="number" min="0" value={price} onChange={setPrice} placeholder="Price per item" />
        </div>

        <div style={{ marginTop:16 }}>
          <button type="button" className="purchase-btn purchase-btn-primary" onClick={addItem}>
            + Add Item
          </button>
        </div>

        <hr className="purchase-divider" />

        <h3 className="purchase-section-title">
          <span>03</span> Purchase Items
        </h3>

        <div className="purchase-table-wrap">
          <table className="purchase-table">
            <thead>
              <tr>
                <th>Product</th><th>Code</th><th>Quantity</th>
                <th>Purchase Price</th><th>Total</th><th>Action</th>
              </tr>
            </thead>
            <tbody>
              {cart.map((item, index) => (
                <tr key={index}>
                  <td><strong>{item.productName}</strong></td>
                  <td>{item.code || "-"}</td>
                  <td>{item.qty}</td>
                  <td>{money(item.purchasePrice)}</td>
                  <td><strong>{money(item.qty * item.purchasePrice)}</strong></td>
                  <td>
                    <button type="button" className="purchase-btn purchase-btn-remove" onClick={() => removeItem(index)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
              {cart.length === 0 && (
                <tr><td colSpan="6" className="purchase-empty">No purchase items added yet. Select a product above to get started.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="purchase-summary">
          <div className="purchase-summary-total">
            <span>Purchase Total</span>
            <span>{money(total)}</span>
          </div>
          <div className="purchase-summary-row">
            <span>Total Items</span><strong>{cart.length}</strong>
          </div>
          <Field label="Amount Paid" type="number" min="0" value={paid} onChange={setPaid} placeholder="Enter paid amount" />
          <div className="purchase-balance">
            <span>Remaining Balance</span><span>{money(balance)}</span>
          </div>
          <button type="button" className="purchase-btn purchase-btn-gold" onClick={savePurchase}>
            ✓ Save Purchase & Update Stock
          </button>
        </div>
      </div>

      <div className="purchase-card">
        <div className="purchase-history-heading">
          <h2>Purchase History</h2>
          <span className="purchase-count">{purchases.length} Records</span>
        </div>

        <div className="purchase-table-wrap">
          <table className="purchase-table">
            <thead>
              <tr>
                <th>Date</th><th>Invoice</th><th>Supplier</th>
                <th>Items</th><th>Total</th><th>Paid</th><th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td>{p.date}</td>
                  <td>{p.invoiceNo || "-"}</td>
                  <td><strong>{p.supplier}</strong></td>
                  <td>{p.items?.length || 0}</td>
                  <td>{money(p.total)}</td>
                  <td>{money(p.paid)}</td>
                  <td style={{ color: Number(p.remaining) > 0 ? "#c17d27" : "#15966b", fontWeight:800 }}>
                    {money(p.remaining)}
                  </td>
                </tr>
              ))}
              {purchases.length === 0 && (
                <tr><td colSpan="7" className="purchase-empty">No purchases recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, placeholder, type = "text", min }) {
  return (
    <div className="purchase-field">
      <label>{label}</label>
      <input
        type={type}
        min={min}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || ""}
      />
    </div>
  );
}
