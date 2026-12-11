
import React, { useMemo, useState } from "react";
import { getData, saveData } from "./storage.js";

const supplierKey = (name, phone) =>
  `${String(name || "").trim().toLowerCase()}|${String(phone || "").replace(/\D/g, "")}`;

const money = (value) =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK");

export default function Purchases() {
  const [products, setProducts] = useState(() => getData("products", []));
  const [purchases, setPurchases] = useState(() => getData("purchases", []));
  const [payments, setPayments] = useState(() =>
    getData("supplier_payments", [])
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

  const [paymentSupplier, setPaymentSupplier] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [paymentNote, setPaymentNote] = useState("");

  const total = cart.reduce(
    (sum, item) => sum + item.qty * item.purchasePrice, 0
  );
  const paidAmount = Math.max(0, Number(paid) || 0);
  const balance = Math.max(0, total - paidAmount);

  const supplierSummary = useMemo(() => {
    const map = new Map();

    purchases.forEach((p) => {
      const key = supplierKey(p.supplier, p.phone);
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: p.supplier,
          phone: p.phone || "",
          total: 0,
          paid: 0,
          outstanding: 0,
        });
      }
      const item = map.get(key);
      item.total += Number(p.total || 0);
      item.paid += Number(p.paid || 0);
      item.outstanding += Number(p.remaining || 0);
    });

    payments.forEach((payment) => {
      const key = supplierKey(payment.supplier, payment.phone);
      if (map.has(key)) {
        map.get(key).paid += Number(payment.amount || 0);
        map.get(key).outstanding -= Number(payment.amount || 0);
      }
    });

    return Array.from(map.values()).map((s) => ({
      ...s,
      outstanding: Math.max(0, s.outstanding),
    }));
  }, [purchases, payments]);

  const totalOutstanding = supplierSummary.reduce(
    (sum, s) => sum + s.outstanding, 0
  );
  const totalSupplierPurchases = supplierSummary.reduce(
    (sum, s) => sum + s.total, 0
  );
  const totalSupplierPaid = supplierSummary.reduce(
    (sum, s) => sum + s.paid, 0
  );

  const selectedSupplier = supplierSummary.find(
    (s) => s.key === paymentSupplier
  );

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

  const removeItem = (index) =>
    setCart((old) => old.filter((_, i) => i !== index));

  const savePurchase = () => {
    if (!supplier.trim()) return alert("Please enter supplier name.");
    if (!cart.length) return alert("Please add at least one product.");
    if (paidAmount > total)
      return alert("Paid amount cannot be greater than total.");

    const updatedProducts = products.map((product) => {
      const item = cart.find(
        (cartItem) =>
          (cartItem.productId != null && product.id === cartItem.productId) ||
          (cartItem.productId == null &&
            String(product.id ?? product.code ?? product.name) ===
              cartItem.productKey)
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

  const saveSupplierPayment = () => {
    if (!selectedSupplier) return alert("Please select a supplier.");

    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0)
      return alert("Enter a valid payment amount.");

    if (amount > selectedSupplier.outstanding)
      return alert("Payment cannot be greater than outstanding balance.");

    const payment = {
      id: Date.now(),
      supplier: selectedSupplier.name,
      phone: selectedSupplier.phone,
      amount,
      date: paymentDate,
      note: paymentNote.trim(),
      createdAt: new Date().toISOString(),
    };

    const updatedPayments = [payment, ...payments];
    saveData("supplier_payments", updatedPayments);
    setPayments(updatedPayments);

    alert("Supplier payment recorded successfully!");
    setPaymentAmount("");
    setPaymentNote("");
  };

  return (
    <div className="purchase-page">
      <style>{`
        .purchase-page {
          padding:4px;color:#17243a;
          --pgold:#c6a15b;--pnavy:#14243d;--pborder:#e7ebf2;
        }
        .purchase-page * {box-sizing:border-box}
        .purchase-heading {
          display:flex;justify-content:space-between;align-items:center;
          gap:15px;margin-bottom:22px;
        }
        .purchase-heading h2 {font-size:23px;font-weight:800;margin:0}
        .purchase-heading p {color:#7d899c;font-size:12px;margin-top:7px}
        .purchase-tag,.purchase-count {
          background:#f8f0df;color:#94702f;padding:8px 12px;
          border-radius:30px;font-size:10px;font-weight:800;
        }
        .purchase-card {
          background:white;border:1px solid var(--pborder);
          border-radius:16px;padding:22px;margin-bottom:20px;
          box-shadow:0 7px 24px #14213a0b;
        }
        .purchase-section-title {
          display:flex;align-items:center;gap:10px;
          font-size:15px;font-weight:800;margin:0 0 17px;
        }
        .purchase-section-title span {
          display:grid;place-items:center;width:31px;height:31px;
          background:#f8f0df;color:#987638;border-radius:9px;font-size:13px;
        }
        .purchase-grid {
          display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
          gap:15px;
        }
        .purchase-product-grid {
          display:grid;grid-template-columns:2fr 1fr 1fr;
          gap:14px;align-items:end;
        }
        .purchase-field {display:flex;flex-direction:column;gap:7px;min-width:0}
        .purchase-field label {margin:0;color:#526178;font-size:11px;font-weight:750}
        .purchase-field input,.purchase-field select {
          width:100%;min-width:0;height:44px;padding:0 13px;
          border:1px solid #dfe5ee;border-radius:10px;
          background:white;color:#17243a;font-size:12px;
        }
        .purchase-field input:focus,.purchase-field select:focus {
          outline:none;border-color:var(--pgold);box-shadow:0 0 0 3px #c6a15b20;
        }
        .purchase-divider {border:0;border-top:1px solid #edf0f5;margin:23px 0}
        .purchase-btn {
          display:inline-flex;align-items:center;justify-content:center;
          gap:8px;min-height:41px;padding:0 16px;border:0;
          border-radius:9px;font-size:12px;font-weight:800;cursor:pointer;
          transition:.2s;
        }
        .purchase-btn:hover {transform:translateY(-2px)}
        .purchase-btn-primary {
          background:linear-gradient(120deg,#172943,#344c69);
          color:white;box-shadow:0 5px 13px #17294320;
        }
        .purchase-btn-primary:hover {background:linear-gradient(120deg,#a77e35,#d6b36a);color:#14213a}
        .purchase-btn-gold {
          width:100%;min-height:48px;
          background:linear-gradient(120deg,#b18a45,#dfc17f);
          color:#17243a;font-size:13px;
        }
        .purchase-btn-remove {
          background:#fff0f0;color:#c3434d;border:1px solid #f4dada;
          min-height:32px;padding:0 10px;font-size:11px;
        }
        .purchase-table-wrap {width:100%;overflow-x:auto;border:1px solid var(--pborder);border-radius:11px}
        .purchase-table {width:100%;min-width:650px;border-collapse:collapse}
        .purchase-table th {
          background:#f5f7fa;color:#58677e;padding:14px 12px;
          font-size:10px;font-weight:800;text-align:left;text-transform:uppercase;
        }
        .purchase-table td {
          padding:13px 12px;border-top:1px solid #edf0f5;
          font-size:12px;color:#43516a;
        }
        .purchase-table tbody tr:hover {background:#fcfaf5}
        .purchase-empty {text-align:center!important;padding:26px!important;color:#929bad!important}
        .purchase-summary {
          width:100%;max-width:390px;margin:22px 0 0 auto;
          padding:19px;background:#f8f9fc;border:1px solid var(--pborder);
          border-radius:13px;
        }
        .purchase-summary-row,.purchase-summary-total,.purchase-balance {
          display:flex;justify-content:space-between;gap:10px;
        }
        .purchase-summary-row {margin-bottom:13px;font-size:12px;color:#66738a}
        .purchase-summary-total {
          padding-bottom:14px;margin-bottom:14px;
          border-bottom:1px solid #e3e8f0;font-size:15px;font-weight:800;
        }
        .purchase-balance {
          margin:15px 0;padding:12px;border-radius:9px;
          background:#fff4df;color:#8b682e;font-size:12px;font-weight:800;
        }
        .purchase-history-heading {
          display:flex;align-items:center;justify-content:space-between;
          gap:10px;margin-bottom:17px;
        }
        .purchase-history-heading h2 {font-size:17px;margin:0}
        .purchase-kpis {
          display:grid;grid-template-columns:repeat(3,minmax(0,1fr));
          gap:13px;margin-bottom:20px;
        }
        .purchase-kpi {
          padding:17px;border:1px solid var(--pborder);border-radius:12px;
          background:linear-gradient(145deg,#fff,#f8f9fc);
        }
        .purchase-kpi small {display:block;color:#77849a;font-size:11px;font-weight:700}
        .purchase-kpi strong {display:block;margin-top:9px;font-size:19px;color:#172943}
        .purchase-kpi.due strong {color:#c17d27}
        .purchase-kpi.paid strong {color:#15966b}
        .purchase-payment-form {
          display:grid;grid-template-columns:1.5fr 1fr 1fr;
          gap:14px;align-items:end;
        }
        .purchase-note {grid-column:1 / -1}
        .purchase-payment-history {margin-top:20px}
        .purchase-positive {color:#15966b!important;font-weight:800}
        .purchase-due {color:#c17d27!important;font-weight:800}
        @media(max-width:700px) {
          .purchase-page {padding:0}
          .purchase-card {padding:15px;border-radius:13px}
          .purchase-heading {align-items:flex-start;flex-direction:column}
          .purchase-heading h2 {font-size:20px}
          .purchase-grid,.purchase-product-grid,.purchase-payment-form {grid-template-columns:1fr}
          .purchase-kpis {grid-template-columns:1fr}
          .purchase-summary {max-width:100%}
          .purchase-note {grid-column:auto}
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
        <h3 className="purchase-section-title"><span>01</span> Supplier Details</h3>
        <div className="purchase-grid">
          <Field label="Supplier Name" value={supplier} onChange={setSupplier} placeholder="Enter supplier name" />
          <Field label="Supplier Phone" value={phone} onChange={setPhone} placeholder="Enter phone number" />
          <Field label="Supplier Address" value={address} onChange={setAddress} placeholder="Enter supplier address" />
          <Field label="Supplier Invoice Number" value={invoiceNo} onChange={setInvoiceNo} placeholder="Enter invoice number" />
          <Field label="Purchase Date" type="date" value={purchaseDate} onChange={setPurchaseDate} />
        </div>

        <hr className="purchase-divider" />

        <h3 className="purchase-section-title"><span>02</span> Add Purchase Items</h3>
        <div className="purchase-product-grid">
          <div className="purchase-field">
            <label>Select Product</label>
            <select value={selectedProduct} onChange={(e) => {
              const value = e.target.value;
              setSelectedProduct(value);
              const p = products.find((x) => String(x.id ?? x.code ?? x.name) === value);
              setPrice(p?.purchasePrice ?? p?.purchase_price ?? "");
            }}>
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

        <div style={{marginTop:16}}>
          <button className="purchase-btn purchase-btn-primary" type="button" onClick={addItem}>+ Add Item</button>
        </div>

        <hr className="purchase-divider" />

        <h3 className="purchase-section-title"><span>03</span> Purchase Items</h3>
        <div className="purchase-table-wrap">
          <table className="purchase-table">
            <thead><tr><th>Product</th><th>Code</th><th>Quantity</th><th>Purchase Price</th><th>Total</th><th>Action</th></tr></thead>
            <tbody>
              {cart.map((item, index) => (
                <tr key={index}>
                  <td><strong>{item.productName}</strong></td>
                  <td>{item.code || "-"}</td>
                  <td>{item.qty}</td>
                  <td>{money(item.purchasePrice)}</td>
                  <td><strong>{money(item.qty * item.purchasePrice)}</strong></td>
                  <td><button className="purchase-btn purchase-btn-remove" type="button" onClick={() => removeItem(index)}>Remove</button></td>
                </tr>
              ))}
              {!cart.length && <tr><td colSpan="6" className="purchase-empty">No purchase items added yet.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="purchase-summary">
          <div className="purchase-summary-total"><span>Purchase Total</span><span>{money(total)}</span></div>
          <div className="purchase-summary-row"><span>Total Products</span><strong>{cart.length}</strong></div>
          <Field label="Amount Paid" type="number" min="0" value={paid} onChange={setPaid} placeholder="Enter paid amount" />
          <div className="purchase-balance"><span>Remaining Balance</span><span>{money(balance)}</span></div>
          <button className="purchase-btn purchase-btn-gold" type="button" onClick={savePurchase}>✓ Save Purchase & Update Stock</button>
        </div>
      </div>

      <div className="purchase-card">
        <div className="purchase-history-heading">
          <h2>Supplier Outstanding Overview</h2>
          <span className="purchase-count">{supplierSummary.length} Suppliers</span>
        </div>

        <div className="purchase-kpis">
          <div className="purchase-kpi">
            <small>Total Supplier Purchases</small>
            <strong>{money(totalSupplierPurchases)}</strong>
          </div>
          <div className="purchase-kpi paid">
            <small>Total Payments Recorded</small>
            <strong>{money(totalSupplierPaid)}</strong>
          </div>
          <div className="purchase-kpi due">
            <small>Total Outstanding</small>
            <strong>{money(totalOutstanding)}</strong>
          </div>
        </div>

        <div className="purchase-table-wrap">
          <table className="purchase-table">
            <thead><tr><th>Supplier</th><th>Phone</th><th>Total Purchases</th><th>Total Paid</th><th>Outstanding</th></tr></thead>
            <tbody>
              {supplierSummary.map((s) => (
                <tr key={s.key}>
                  <td><strong>{s.name}</strong></td>
                  <td>{s.phone || "-"}</td>
                  <td>{money(s.total)}</td>
                  <td className="purchase-positive">{money(s.paid)}</td>
                  <td className={s.outstanding > 0 ? "purchase-due" : "purchase-positive"}>{money(s.outstanding)}</td>
                </tr>
              ))}
              {!supplierSummary.length && <tr><td colSpan="5" className="purchase-empty">Supplier records will appear here after purchases are saved.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="purchase-card">
        <h3 className="purchase-section-title"><span>04</span> Record Supplier Payment</h3>
        <p style={{fontSize:12,color:"#77849a",marginBottom:18}}>
          Record a new payment to reduce a supplier's outstanding balance.
        </p>

        <div className="purchase-payment-form">
          <div className="purchase-field">
            <label>Select Supplier</label>
            <select value={paymentSupplier} onChange={(e) => setPaymentSupplier(e.target.value)}>
              <option value="">Choose supplier</option>
              {supplierSummary.filter((s) => s.outstanding > 0).map((s) => (
                <option key={s.key} value={s.key}>{s.name} — {money(s.outstanding)} due</option>
              ))}
            </select>
          </div>
          <Field label="Payment Amount" type="number" min="0" value={paymentAmount} onChange={setPaymentAmount} placeholder="Enter amount" />
          <Field label="Payment Date" type="date" value={paymentDate} onChange={setPaymentDate} />
          <div className="purchase-note">
            <Field label="Payment Note (Optional)" value={paymentNote} onChange={setPaymentNote} placeholder="Cash, bank transfer or payment details" />
          </div>
        </div>

        {selectedSupplier && (
          <div className="purchase-balance" style={{marginTop:18}}>
            <span>Supplier Outstanding</span>
            <span>{money(selectedSupplier.outstanding)}</span>
          </div>
        )}

        <button
          className="purchase-btn purchase-btn-primary"
          style={{marginTop:16}}
          type="button"
          onClick={saveSupplierPayment}
        >
          ✓ Record Supplier Payment
        </button>

        <div className="purchase-payment-history">
          <div className="purchase-history-heading">
            <h2>Supplier Payment History</h2>
            <span className="purchase-count">{payments.length} Payments</span>
          </div>
          <div className="purchase-table-wrap">
            <table className="purchase-table">
              <thead><tr><th>Date</th><th>Supplier</th><th>Phone</th><th>Amount</th><th>Note</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td>{p.date}</td><td><strong>{p.supplier}</strong></td>
                    <td>{p.phone || "-"}</td>
                    <td className="purchase-positive">{money(p.amount)}</td>
                    <td>{p.note || "-"}</td>
                  </tr>
                ))}
                {!payments.length && <tr><td colSpan="5" className="purchase-empty">No supplier payments recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="purchase-card">
        <div className="purchase-history-heading">
          <h2>Purchase History</h2>
          <span className="purchase-count">{purchases.length} Records</span>
        </div>
        <div className="purchase-table-wrap">
          <table className="purchase-table">
            <thead><tr><th>Date</th><th>Invoice</th><th>Supplier</th><th>Items</th><th>Total</th><th>Paid at Purchase</th><th>Remaining at Purchase</th></tr></thead>
            <tbody>
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td>{p.date}</td><td>{p.invoiceNo || "-"}</td>
                  <td><strong>{p.supplier}</strong></td><td>{p.items?.length || 0}</td>
                  <td>{money(p.total)}</td><td>{money(p.paid)}</td><td>{money(p.remaining)}</td>
                </tr>
              ))}
              {!purchases.length && <tr><td colSpan="7" className="purchase-empty">No purchases recorded yet.</td></tr>}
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
