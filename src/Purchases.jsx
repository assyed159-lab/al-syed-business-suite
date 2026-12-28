
import React, { useEffect, useMemo, useRef, useState } from "react";
import { parseInventoryQuantity } from "./inventoryQuantityUtils.js";
import { buildCsv } from "./csvExportUtils.js";
import {
  getCloudSessionContext,
  createCloudIdempotencyKey,
  getCloudBranchProducts,
  getCloudBranchSuppliers,
  getCloudBranchPurchases,
  getCloudBranchSupplierPayments,
  commitPurchase,
  commitSupplierPayment
} from "./supabase.js";

const supplierKey = (name, phone) =>
  `${String(name || "").trim().toLowerCase()}|${String(phone || "").replace(/\D/g, "")}`;

const money = value =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK");

const getProductPrice = product =>
  product?.purchase ?? product?.purchasePrice ?? product?.purchase_price ?? "";

export default function Purchases({ branchId = "", branchIsDefault = false, canCreatePurchase = false, canCreateSupplierPayment = false }) {
  const [products, setProducts] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [payments, setPayments] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [savingPurchase, setSavingPurchase] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const purchaseKeyRef = useRef(null);
  const paymentKeyRef = useRef(null);
  const [selectedPurchaseSupplier, setSelectedPurchaseSupplier] = useState("");
  const [purchaseHistorySearch, setPurchaseHistorySearch] = useState("");
  const [purchaseHistoryFilter, setPurchaseHistoryFilter] = useState("all");
  const [paymentHistorySearch, setPaymentHistorySearch] = useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("all");

  useEffect(() => {
    let active = true;
    setCloudStatus("loading");
    setProducts([]);
    setPurchases([]);
    setPayments([]);
    setSuppliers([]);
    purchaseKeyRef.current = null;
    paymentKeyRef.current = null;
    (async () => {
      try {
        const session = getCloudSessionContext();
        if (!session.online) throw new Error("Purchase aur supplier payments ke liye online Supabase login zaroori hai.");
        if (!branchId) throw new Error("Pehle active business branch select karein.");
        const [cloudProducts, cloudSuppliers, cloudPurchases, cloudPayments] = await Promise.all([
          getCloudBranchProducts(branchId),
          getCloudBranchSuppliers(branchId),
          getCloudBranchPurchases(branchId),
          getCloudBranchSupplierPayments(branchId)
        ]);
        if (!active) return;
        setProducts(cloudProducts);
        setSuppliers(cloudSuppliers);
        setPurchases(cloudPurchases);
        setPayments(cloudPayments);
        setCloudStatus("ready");
      } catch (error) {
        if (!active) return;
        setCloudStatus("error");
        console.error("Cloud purchase workspace load failed:", error);
      }
    })();
    setCart([]);
    setSelectedPurchaseSupplier("");
    setPaymentSupplier("");
    // Clear all unfinished purchase/payment inputs on branch change.
    setSupplier("");
    setPhone("");
    setAddress("");
    setInvoiceNo("");
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setPaid("");
    setPurchasePaymentMethod("Cash");
    setSelectedProduct("");
    setQty("1");
    setPrice("");
    setPaymentAmount("");
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentNote("");
    setSupplierPaymentMethod("Cash");
    return () => { active = false; };
  }, [branchId, branchIsDefault]);

  const [supplier, setSupplier] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [paid, setPaid] = useState("");
  const [purchasePaymentMethod, setPurchasePaymentMethod] = useState("Cash");

  const [selectedProduct, setSelectedProduct] = useState("");
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState("");
  const [cart, setCart] = useState([]);

  const [paymentSupplier, setPaymentSupplier] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentNote, setPaymentNote] = useState("");
  const [supplierPaymentMethod, setSupplierPaymentMethod] = useState("Cash");

  const registeredSupplier = suppliers.find(s => String(s.id) === selectedPurchaseSupplier);

  const choosePurchaseSupplier = value => {
    setSelectedPurchaseSupplier(value);
    const match = suppliers.find(s => String(s.id) === value);
    if (match) {
      setSupplier(match.name || "");
      setPhone(match.phone || "");
      setAddress(match.address || "");
    } else if (value === "__new__") {
      setSupplier("");
      setPhone("");
      setAddress("");
    }
  };

  const selectedProductData = products.find(
    p => String(p.id ?? p.code ?? p.name) === selectedProduct
  );

  const draftQty = parseInventoryQuantity(qty);
  const draftPrice = Number(price);
  const draftValid =
    !!selectedProductData &&
    draftQty !== null && draftQty > 0 &&
    price !== "" && Number.isFinite(draftPrice) && draftPrice >= 0;

  const draftTotal = draftValid ? draftQty * draftPrice : 0;

  // Show the cart total plus the product currently being entered.
  const total = cart.reduce(
    (sum, item) => sum + Number(item.qty) * Number(item.purchasePrice), 0
  ) + draftTotal;

  const paidAmount = canCreateSupplierPayment ? Math.max(0, Number(paid) || 0) : 0;
  const balance = Math.max(0, total - paidAmount);

  const supplierSummary = useMemo(() => {
    const map = new Map();

    purchases.forEach(p => {
      const key = supplierKey(p.supplier, p.phone);
      if (!map.has(key)) {
        map.set(key, {
          key, name: p.supplier, phone: p.phone || "", supplierId: p.supplierId || null,
          total: 0, paid: 0, outstanding: 0
        });
      }
      const item = map.get(key);
      item.total += Number(p.total || 0);
      item.paid += Number(p.paid || 0);
      item.outstanding += Number(p.remaining || 0);
    });

    return Array.from(map.values()).map(s => ({
      ...s, outstanding: Math.max(0, s.outstanding)
    }));
  }, [purchases]);

  const totalOutstanding = supplierSummary.reduce((s, x) => s + x.outstanding, 0);
  const totalSupplierPurchases = supplierSummary.reduce((s, x) => s + x.total, 0);
  const totalSupplierPaid = supplierSummary.reduce((s, x) => s + x.paid, 0);
  const totalPaymentDetailGap = purchases.reduce((sum, purchase) => sum + Number(purchase.paymentDetailGap || 0), 0);

  const selectedSupplier = supplierSummary.find(s => s.key === paymentSupplier);

  const addItem = () => {
    if (!draftValid) {
      if (!selectedProductData) return alert("Please select a product.");
      if (draftQty === null || draftQty <= 0) return alert("Enter a valid quantity (up to 3 decimal places).");
      return alert("Enter a valid purchase price.");
    }

    const product = selectedProductData;
    const productKey = selectedProduct;

    setCart(old => {
      const existing = old.find(item => item.productKey === productKey);
      if (existing) {
        return old.map(item =>
          item.productKey === productKey
            ? { ...item, qty: item.qty + draftQty, purchasePrice: draftPrice }
            : item
        );
      }
      return [...old, {
        productKey,
        productId: product.id,
        productName: product.name,
        code: product.code || "",
        qty: draftQty,
        purchasePrice: draftPrice
      }];
    });

    setQty("1");
    setPrice("");
    setSelectedProduct("");
  };

  const removeItem = index => setCart(old => old.filter((_, i) => i !== index));

  const savePurchase = async () => {
    if (!canCreatePurchase) return alert("Aapko purchase create karne ki permission nahi di gayi.");
    if (!canCreateSupplierPayment && Number(paid || 0) > 0) return alert("Aapko supplier payment ki permission nahi di gayi. Purchase unpaid save karein.");
    if (cloudStatus !== "ready" || savingPurchase) return alert("Cloud purchase system ready nahi.");
    if (!supplier.trim()) return alert("Please enter supplier name.");

    let finalCart = [...cart];
    if (selectedProduct && draftValid) {
      const existingIndex = finalCart.findIndex(item => item.productKey === selectedProduct);
      if (existingIndex >= 0) {
        finalCart[existingIndex] = { ...finalCart[existingIndex], qty: draftQty, purchasePrice: draftPrice };
      } else {
        finalCart.push({
          productKey: selectedProduct,
          productId: selectedProductData.id,
          productName: selectedProductData.name,
          code: selectedProductData.code || "",
          qty: draftQty,
          purchasePrice: draftPrice
        });
      }
    }
    if (!finalCart.length) return alert("Please add at least one product.");
    if (selectedProduct && !draftValid) return alert("Please complete the selected product quantity and price.");

    const finalTotal = Number(finalCart.reduce((sum, item) => sum + Number(item.qty) * Number(item.purchasePrice), 0).toFixed(2));
    if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > finalTotal)
      return alert("Paid amount cannot be greater than total.");

    const session = getCloudSessionContext();
    if (!session.online || !session.businessId || !branchId) {
      setCloudStatus("error");
      return alert("Online login ya branch connection available nahi. Purchase local save nahi hogi.");
    }
    const cloudItems = finalCart.map(item => {
      const product = products.find(p => String(p.id) === String(item.productId));
      return product ? { product_id: product.id, quantity: Number(item.qty), purchase_price: Number(item.purchasePrice) } : null;
    });
    if (cloudItems.some(item => !item)) return alert("Cart ka product cloud inventory mein nahi mila. Purchase save nahi hui.");

    if (!purchaseKeyRef.current) {
      try { purchaseKeyRef.current = createCloudIdempotencyKey(); }
      catch (error) { return alert(error.message); }
    }
    const payload = {
      branch_id: branchId,
      supplier_id: registeredSupplier?.id || null,
      supplier_name: supplier.trim(),
      supplier_phone: phone.trim() || null,
      supplier_address: address.trim() || null,
      invoice_number: invoiceNo.trim() || null,
      purchase_date: purchaseDate,
      paid: Number(paidAmount.toFixed(2)),
      payment_method: String(purchasePaymentMethod || "Cash").toLowerCase(),
      items: cloudItems
    };

    setSavingPurchase(true);
    try {
      const result = await commitPurchase({
        businessId: session.businessId,
        idempotencyKey: purchaseKeyRef.current,
        payload
      });
      if (!result?.success || !result?.purchase_id) throw new Error("Cloud database ne purchase confirmation return nahi ki.");
      try {
        const [cloudProducts, cloudSuppliers, cloudPurchases, cloudPayments] = await Promise.all([
          getCloudBranchProducts(branchId),
          getCloudBranchSuppliers(branchId),
          getCloudBranchPurchases(branchId),
          getCloudBranchSupplierPayments(branchId)
        ]);
        setProducts(cloudProducts);
        setSuppliers(cloudSuppliers);
        setPurchases(cloudPurchases);
        setPayments(cloudPayments);
        setCloudStatus("ready");
        purchaseKeyRef.current = null;
      } catch (refreshError) {
        setCloudStatus("error");
        console.error("Purchase committed; refresh failed:", refreshError);
        throw new Error("Purchase cloud mein commit ho gayi, lekin refresh fail hua. Duplicate se bachne ke liye isi cart ko retry karein.");
      }
      window.dispatchEvent(new Event("purchaseUpdated"));
      alert("Cloud purchase saved!\nTotal: " + money(result.total) + "\nPaid: " + money(result.paid) + "\nRemaining: " + money(result.remaining) + "\nInventory stock updated.");
      setSelectedPurchaseSupplier("");
      setSupplier("");
      setPhone("");
      setAddress("");
      setInvoiceNo("");
      setPaid("");
      setCart([]);
      setSelectedProduct("");
      setQty("1");
      setPrice("");
    } catch (error) {
      alert("Cloud purchase confirm nahi hui: " + (error?.message || "Unknown error") + "\nCart clear na karein. Retry par isi transaction key ka istemal hoga.");
    } finally {
      setSavingPurchase(false);
    }
  };

  const saveSupplierPayment = async () => {
    if (!canCreateSupplierPayment) return alert("Aapko supplier payment ki permission nahi di gayi.");
    if (cloudStatus !== "ready" || savingPayment) return alert("Cloud supplier payment system ready nahi.");
    if (!selectedSupplier?.supplierId) return alert("Cloud supplier record select karein.");
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) return alert("Enter a valid payment amount.");
    if (amount > selectedSupplier.outstanding) return alert("Payment outstanding se zyada nahi ho sakti. Current due: " + money(selectedSupplier.outstanding));

    const session = getCloudSessionContext();
    if (!session.online || !session.businessId) {
      setCloudStatus("error");
      return alert("Online login available nahi. Payment local save nahi hogi.");
    }
    if (!paymentKeyRef.current) {
      try { paymentKeyRef.current = createCloudIdempotencyKey(); }
      catch (error) { return alert(error.message); }
    }
    setSavingPayment(true);
    try {
      const result = await commitSupplierPayment({
        businessId: session.businessId,
        idempotencyKey: paymentKeyRef.current,
        payload: {
          branch_id: branchId,
          supplier_id: selectedSupplier.supplierId,
          amount: Number(amount.toFixed(2)),
          payment_date: paymentDate,
          payment_method: String(supplierPaymentMethod || "Cash").toLowerCase(),
          note: paymentNote.trim() || null
        }
      });
      if (!result?.success || !result?.payment_event_id) throw new Error("Cloud database ne supplier payment confirmation return nahi ki.");
      const [cloudPurchases, cloudPayments] = await Promise.all([
        getCloudBranchPurchases(branchId),
        getCloudBranchSupplierPayments(branchId)
      ]);
      setPurchases(cloudPurchases);
      setPayments(cloudPayments);
      paymentKeyRef.current = null;
      window.dispatchEvent(new Event("purchaseUpdated"));
      alert("Supplier payment cloud mein save ho gayi. Outstanding aur cash ledger update ho gaye.");
      setPaymentAmount("");
      setPaymentNote("");
      setSupplierPaymentMethod("Cash");
    } catch (error) {
      alert("Supplier payment confirm nahi hui: " + (error?.message || "Unknown error") + "\nRetry par isi payment key ka istemal hoga.");
    } finally {
      setSavingPayment(false);
    }
  };

  return (
    <div className="purchase-page">
      <style>{`
        .purchase-page{padding:4px;color:#17243a;--gold:#c6a15b;--border:#e7ebf2}
        .purchase-page *{box-sizing:border-box}
        .purchase-heading{display:flex;justify-content:space-between;align-items:center;gap:15px;margin-bottom:22px}
        .purchase-heading h2{font-size:23px;font-weight:800;margin:0}
        .purchase-heading p{color:#7d899c;font-size:12px;margin-top:7px}
        .purchase-tag,.purchase-count{background:#f8f0df;color:#94702f;padding:8px 12px;border-radius:30px;font-size:10px;font-weight:800}
        .purchase-card{background:white;border:1px solid var(--border);border-radius:16px;padding:22px;margin-bottom:20px;box-shadow:0 7px 24px #14213a0b}
        .purchase-section-title{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:800;margin:0 0 17px}
        .purchase-section-title span{display:grid;place-items:center;width:31px;height:31px;background:#f8f0df;color:#987638;border-radius:9px;font-size:13px}
        .purchase-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}
        .purchase-product-grid{display:grid;grid-template-columns:2fr 1fr 1fr;gap:14px;align-items:end}
        .purchase-field{display:flex;flex-direction:column;gap:7px;min-width:0}
        .purchase-field label{color:#526178;font-size:11px;font-weight:750}
        .purchase-field input,.purchase-field select{width:100%;min-width:0;height:44px;padding:0 13px;border:1px solid #dfe5ee;border-radius:10px;background:white;color:#17243a;font-size:12px}
        .purchase-field input:focus,.purchase-field select:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 3px #c6a15b20}
        .purchase-divider{border:0;border-top:1px solid #edf0f5;margin:23px 0}
        .purchase-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:41px;padding:0 16px;border:0;border-radius:9px;font-size:12px;font-weight:800;cursor:pointer}
        .purchase-btn-primary{background:linear-gradient(120deg,#172943,#344c69);color:white}
        .purchase-btn-gold{width:100%;min-height:48px;background:linear-gradient(120deg,#b18a45,#dfc17f);color:#17243a;font-size:13px}
        .purchase-btn-remove{background:#fff0f0;color:#c3434d;border:1px solid #f4dada;min-height:32px;padding:0 10px;font-size:11px}
        .purchase-table-wrap{width:100%;overflow-x:auto;border:1px solid var(--border);border-radius:11px}
        .purchase-table{width:100%;min-width:650px;border-collapse:collapse}
        .purchase-table th{background:#f5f7fa;color:#58677e;padding:14px 12px;font-size:10px;font-weight:800;text-align:left;text-transform:uppercase}
        .purchase-table td{padding:13px 12px;border-top:1px solid #edf0f5;font-size:12px;color:#43516a}
        .purchase-empty{text-align:center!important;padding:26px!important;color:#929bad!important}
        .purchase-summary{width:100%;max-width:390px;margin:22px 0 0 auto;padding:19px;background:#f8f9fc;border:1px solid var(--border);border-radius:13px}
        .purchase-summary-row,.purchase-summary-total,.purchase-balance{display:flex;justify-content:space-between;gap:10px}
        .purchase-summary-row{margin-bottom:13px;font-size:12px;color:#66738a}
        .purchase-summary-total{padding-bottom:14px;margin-bottom:14px;border-bottom:1px solid #e3e8f0;font-size:15px;font-weight:800}
        .purchase-balance{margin:15px 0;padding:12px;border-radius:9px;background:#fff4df;color:#8b682e;font-size:12px;font-weight:800}
        .purchase-preview{margin:12px 0;padding:11px 13px;border-radius:9px;background:#edf6ff;color:#24527b;font-size:12px;font-weight:750;display:flex;justify-content:space-between}
        .purchase-history-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:17px}
        .purchase-history-heading h2{font-size:17px;margin:0}
        .purchase-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin-bottom:20px}
        .purchase-kpi{padding:17px;border:1px solid var(--border);border-radius:12px;background:linear-gradient(145deg,#fff,#f8f9fc)}
        .purchase-kpi small{display:block;color:#77849a;font-size:11px;font-weight:700}
        .purchase-kpi strong{display:block;margin-top:9px;font-size:19px;color:#172943}
        .purchase-kpi.due strong{color:#c17d27}.purchase-kpi.paid strong,.purchase-positive{color:#15966b!important;font-weight:800}
        .purchase-due{color:#c17d27!important;font-weight:800}
        .purchase-payment-form{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:14px;align-items:end}
        .purchase-note{grid-column:1/-1}
        .purchase-payment-history{margin-top:20px}
        @media(max-width:700px){.purchase-page{padding:0}.purchase-card{padding:15px}.purchase-heading{align-items:flex-start;flex-direction:column}.purchase-heading h2{font-size:20px}.purchase-grid,.purchase-product-grid,.purchase-payment-form{grid-template-columns:1fr}.purchase-kpis{grid-template-columns:1fr}.purchase-summary{max-width:100%}.purchase-note{grid-column:auto}}
      `}</style>

      <div role="status" style={{margin:"0 0 14px",padding:"10px 13px",borderRadius:9,background:cloudStatus==="ready"?"#ecfdf5":"#fff7ed",color:cloudStatus==="ready"?"#065f46":"#9a3412",fontSize:13}}>{cloudStatus==="ready"?"Cloud Purchase connected • Stock, supplier balances and payments sync with Supabase.":cloudStatus==="loading"?"Cloud purchase records loading...":"Cloud purchase unavailable • Local purchase/payment saving disabled."}</div>
      {totalPaymentDetailGap > 0.01 && (
        <div role="status" style={{margin:"0 0 14px",padding:"13px 15px",border:"1px solid #f0d7a8",borderRadius:10,background:"#fff8e9",color:"#805b1d",fontSize:12,lineHeight:1.6}}>
          <strong>Earlier paid amounts without payment details: {money(totalPaymentDetailGap)}</strong>
          <div>Yeh amount purchase records mein paid hai, lekin matching supplier payment allocation record nahi mila. Isay cash ledger mein add nahi kiya gaya. Purane records ko manually verify kiye baghair change nahi kiya jayega.</div>
        </div>
      )}
      <div className="purchase-heading">
        <div>
          <h2>Purchase Management</h2>
          <p>Manage supplier purchases, payments and inventory stock.</p>
        </div>
        <span className="purchase-tag">AL SYED BUSINESS SUITE</span>
      </div>

      {canCreatePurchase && <div className="purchase-card">
        <h3 className="purchase-section-title"><span>01</span> Supplier Details</h3>
        <div className="purchase-grid">
          <div className="purchase-field">
            <label>Select Registered Supplier</label>
            <select value={selectedPurchaseSupplier} onChange={e => choosePurchaseSupplier(e.target.value)}>
              <option value="">Choose a supplier</option>
              {suppliers.map(s => <option key={s.id} value={String(s.id)}>{s.name}{s.phone ? ` — ${s.phone}` : ""}</option>)}
              <option value="__new__">+ Add a new supplier</option>
            </select>
          </div>
          <Field label="Supplier Name" value={supplier} onChange={v => { setSupplier(v); setSelectedPurchaseSupplier(""); }} placeholder="Enter supplier name" />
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
            <select value={selectedProduct} onChange={e => {
              const value = e.target.value;
              setSelectedProduct(value);
              const product = products.find(p =>
                String(p.id ?? p.code ?? p.name) === value
              );
              setPrice(product ? String(getProductPrice(product)) : "");
            }}>
              <option value="">Choose product</option>
              {products.map((p, i) => (
                <option key={p.id ?? p.code ?? i} value={String(p.id ?? p.code ?? p.name)}>
                  {p.name} {p.code ? `(${p.code})` : ""}
                </option>
              ))}
            </select>
          </div>
          <Field label="Quantity" type="number" min="0.001" step="0.001" value={qty} onChange={setQty} />
          <Field label="Purchase Price (Editable)" type="number" min="0" value={price} onChange={setPrice} placeholder="Price per item" />
        </div>

        <div className="purchase-preview">
          <span>Current Item Amount</span>
          <span>{money(draftTotal)}</span>
        </div>

        <button className="purchase-btn purchase-btn-primary" type="button" onClick={addItem}>+ Add Item</button>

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
          <div className="purchase-summary-row"><span>Products in Cart</span><strong>{cart.length + (draftValid ? 1 : 0)}</strong></div>
          {canCreateSupplierPayment ? <>
            <Field label="Amount Paid" type="number" min="0" value={paid} onChange={setPaid} placeholder="Enter paid amount" />
            <div className="purchase-field">
              <label>Payment Method</label>
              <select value={purchasePaymentMethod} onChange={e => setPurchasePaymentMethod(e.target.value)}>
                <option>Cash</option><option>JazzCash</option><option>Easypaisa</option><option>Bank</option>
              </select>
            </div>
          </> : <p style={{fontSize:12,color:"#9a3412"}}>Supplier payment permission nahi hai; purchase unpaid record hogi.</p>}
          <div className="purchase-balance"><span>Remaining Balance</span><span>{money(balance)}</span></div>
          <button className="purchase-btn purchase-btn-gold" type="button" onClick={savePurchase} disabled={cloudStatus !== "ready" || savingPurchase} style={{opacity:cloudStatus === "ready" && !savingPurchase ? 1 : .55}}>✓ {savingPurchase ? "Saving Cloud Purchase..." : "Save Cloud Purchase & Update Stock"}</button>
        </div>
      </div>}

      <div className="purchase-card">
        <div className="purchase-history-heading">
          <h2>Supplier Outstanding Overview</h2>
          <span className="purchase-count">{supplierSummary.length} Suppliers</span>
        </div>
        <div className="purchase-kpis">
          <div className="purchase-kpi"><small>Total Supplier Purchases</small><strong>{money(totalSupplierPurchases)}</strong></div>
          <div className="purchase-kpi paid"><small>Total Payments Recorded</small><strong>{money(totalSupplierPaid)}</strong></div>
          <div className="purchase-kpi due"><small>Total Outstanding</small><strong>{money(totalOutstanding)}</strong></div>
        </div>
        <div className="purchase-table-wrap">
          <table className="purchase-table">
            <thead><tr><th>Supplier</th><th>Phone</th><th>Total Purchases</th><th>Total Paid</th><th>Outstanding</th></tr></thead>
            <tbody>
              {supplierSummary.map(s => (
                <tr key={s.key}>
                  <td><strong>{s.name}</strong></td><td>{s.phone || "-"}</td>
                  <td>{money(s.total)}</td><td className="purchase-positive">{money(s.paid)}</td>
                  <td className={s.outstanding > 0 ? "purchase-due" : "purchase-positive"}>{money(s.outstanding)}</td>
                </tr>
              ))}
              {!supplierSummary.length && <tr><td colSpan="5" className="purchase-empty">Supplier records will appear here after purchases are saved.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="purchase-card">
        {canCreateSupplierPayment && <>
        <h3 className="purchase-section-title"><span>04</span> Record Supplier Payment</h3>
        <p style={{fontSize:12,color:"#77849a",marginBottom:18}}>Record a new payment to reduce a supplier's outstanding balance.</p>
        <div className="purchase-payment-form">
          <div className="purchase-field">
            <label>Select Supplier</label>
            <select value={paymentSupplier} onChange={e => setPaymentSupplier(e.target.value)}>
              <option value="">Choose supplier</option>
              {supplierSummary.filter(s => s.outstanding > 0).map(s => (
                <option key={s.key} value={s.key}>{s.name} — {money(s.outstanding)} due</option>
              ))}
            </select>
          </div>
          <Field label="Payment Amount" type="number" min="0" value={paymentAmount} onChange={setPaymentAmount} placeholder="Enter amount" />
          <Field label="Payment Date" type="date" value={paymentDate} onChange={setPaymentDate} />
          <div className="purchase-field">
            <label>Payment Method</label>
            <select value={supplierPaymentMethod} onChange={e => setSupplierPaymentMethod(e.target.value)}>
              <option>Cash</option><option>JazzCash</option><option>Easypaisa</option><option>Bank</option>
            </select>
          </div>
          <div className="purchase-note"><Field label="Payment Note (Optional)" value={paymentNote} onChange={setPaymentNote} placeholder="Cash, bank transfer or payment details" /></div>
        </div>
        {selectedSupplier && <div className="purchase-balance"><span>Supplier Outstanding</span><span>{money(selectedSupplier.outstanding)}</span></div>}
        <button className="purchase-btn purchase-btn-primary" style={{marginTop:16,opacity:cloudStatus === "ready" && !savingPayment ? 1 : .55}} type="button" onClick={saveSupplierPayment} disabled={cloudStatus !== "ready" || savingPayment}>✓ {savingPayment ? "Saving..." : "Record Cloud Supplier Payment"}</button>
        </>}

        <div className="purchase-payment-history">
          <div className="purchase-history-heading" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><h2>Supplier Payment History</h2><div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}><span className="purchase-count">{visiblePayments.length} shown / {payments.length} payments</span><button type="button" className="purchase-btn purchase-btn-gold" onClick={exportVisiblePayments} disabled={cloudStatus !== "ready" || !visiblePayments.length}>Export Visible CSV</button></div></div>
          <div className="purchase-history-controls" style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "12px 0" }}>
            <input aria-label="Search supplier payment history" value={paymentHistorySearch} onChange={e => setPaymentHistorySearch(e.target.value)} placeholder="Search supplier, date or method..." style={{ flex: "1 1 220px", minWidth: 0 }} disabled={cloudStatus !== "ready"} />
            <select aria-label="Filter supplier payments by method" value={paymentMethodFilter} onChange={e => setPaymentMethodFilter(e.target.value)} disabled={cloudStatus !== "ready"}>
              <option value="all">All methods</option>
              <option value="cash">Cash</option>
              <option value="jazzcash">JazzCash</option>
              <option value="easypaisa">Easypaisa</option>
              <option value="bank">Bank</option>
            </select>
          </div>
          <div className="purchase-table-wrap">
            <table className="purchase-table">
              <thead><tr><th>Date</th><th>Supplier</th><th>Phone</th><th>Amount</th><th>Method</th><th>Allocated Purchase Invoices</th><th>Note / Reference</th></tr></thead>
              <tbody>
                {visiblePayments.map(p => <tr key={p.id}>
                  <td>{p.date}</td><td><strong>{p.supplier}</strong></td><td>{p.phone || "-"}</td>
                  <td className="purchase-positive">{money(p.amount)}</td><td>{String(p.method || "cash").toUpperCase()}</td>
                  <td>
                    {p.allocations?.length
                      ? p.allocations.map((a, i) => <div key={a.purchaseId + "-" + i} style={{marginBottom:4}}><strong>{a.invoiceNo}</strong> · {money(a.amount)}</div>)
                      : <span style={{color:"#9a6a25"}}>Allocation detail unavailable</span>}
                    {p.allocationGap > 0 && <div style={{color:"#b45309",fontSize:10,marginTop:4}}>Unallocated: {money(p.allocationGap)}</div>}
                  </td>
                  <td>{p.note || p.reference || "-"}</td>
                </tr>)}
                {!payments.length && <tr><td colSpan="7" className="purchase-empty">No supplier payments recorded yet.</td></tr>}{payments.length > 0 && !visiblePayments.length && <tr><td colSpan="7" className="purchase-empty">No payments match the current search or method filter.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="purchase-card">
        <div className="purchase-history-heading" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><h2>Purchase History</h2><div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}><span className="purchase-count">{visiblePurchases.length} shown / {purchases.length} records</span><button type="button" className="purchase-btn purchase-btn-gold" onClick={exportVisiblePurchases} disabled={cloudStatus !== "ready" || !visiblePurchases.length}>Export Visible CSV</button></div></div>
        <div className="purchase-history-controls" style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "12px 0" }}>
          <input aria-label="Search purchase history" value={purchaseHistorySearch} onChange={e => setPurchaseHistorySearch(e.target.value)} placeholder="Search supplier, invoice or date..." style={{ flex: "1 1 220px", minWidth: 0 }} disabled={cloudStatus !== "ready"} />
          <select aria-label="Filter purchase history by balance" value={purchaseHistoryFilter} onChange={e => setPurchaseHistoryFilter(e.target.value)} disabled={cloudStatus !== "ready"}>
            <option value="all">All purchases</option>
            <option value="due">Outstanding only</option>
            <option value="settled">Fully paid</option>
          </select>
        </div>
        <div className="purchase-table-wrap">
          <table className="purchase-table">
            <thead><tr><th>Date</th><th>Invoice</th><th>Supplier</th><th>Items</th><th>Total</th><th>Paid</th><th>Payment Detail</th><th>Remaining</th></tr></thead>
            <tbody>
              {visiblePurchases.map(p => (
                <tr key={p.id}>
                  <td>{p.date}</td><td>{p.invoiceNo || "-"}</td><td><strong>{p.supplier}</strong></td>
                  <td>{p.items?.length || 0}</td><td>{money(p.total)}</td><td>{money(p.paid)}</td>
                  <td>{Number(p.paymentDetailGap || 0) > 0.01
                    ? <span className="purchase-due">Earlier paid — detail missing ({money(p.paymentDetailGap)})</span>
                    : <span className="purchase-positive">Recorded</span>}</td>
                  <td>{money(p.remaining)}</td>
                </tr>
              ))}
              {!purchases.length && <tr><td colSpan="8" className="purchase-empty">No purchases recorded yet.</td></tr>}{purchases.length > 0 && !visiblePurchases.length && <tr><td colSpan="8" className="purchase-empty">No purchases match the current search or balance filter.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, placeholder, type = "text", min, step }) {
  const visiblePurchases = useMemo(() => {
    const query = purchaseHistorySearch.trim().toLowerCase();
    return purchases.filter(p => {
      const matchesSearch = !query || [p.supplier, p.invoiceNo, p.date].some(value => String(value || "").toLowerCase().includes(query));
      const outstanding = Number(p.remaining || 0) > 0.009;
      const matchesBalance = purchaseHistoryFilter === "all" || (purchaseHistoryFilter === "due" ? outstanding : !outstanding);
      return matchesSearch && matchesBalance;
    }).slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }, [purchases, purchaseHistorySearch, purchaseHistoryFilter]);

  function downloadHistoryCsv(rows, prefix) {
    if (cloudStatus !== "ready" || rows.length <= 1) return;
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const dateLabel = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-" + prefix + "-" + (branchId || "branch") + "-" + dateLabel + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportVisiblePayments() {
    const rows = [
      ["Payment Date", "Supplier", "Amount (PKR)", "Payment Method", "Allocated Invoices"],
      ...visiblePayments.map(payment => [
        payment.date || "",
        payment.supplier || "",
        Number(payment.amount || 0),
        String(payment.method || "cash").toUpperCase(),
        (payment.allocations || []).map(allocation => allocation.invoiceNo).filter(Boolean).join("; ")
      ])
    ];
    downloadHistoryCsv(rows, "supplier-payments");
  }

  function exportVisiblePurchases() {
    const rows = [
      ["Purchase Date", "Invoice", "Supplier", "Item Count", "Total (PKR)", "Paid (PKR)", "Remaining (PKR)", "Payment Detail Status"],
      ...visiblePurchases.map(purchase => [
        purchase.date || "",
        purchase.invoiceNo || "",
        purchase.supplier || "",
        Number(purchase.items?.length || 0),
        Number(purchase.total || 0),
        Number(purchase.paid || 0),
        Number(purchase.remaining || 0),
        Number(purchase.paymentDetailGap || 0) > 0.01 ? "Earlier payment detail unavailable" : "Recorded"
      ])
    ];
    downloadHistoryCsv(rows, "purchases");
  }

  const visiblePayments = useMemo(() => {
    const query = paymentHistorySearch.trim().toLowerCase();
    return payments.filter(payment => {
      const matchesSearch = !query || [payment.supplier, payment.date, payment.method].some(value => String(value || "").toLowerCase().includes(query));
      const method = String(payment.method || "cash").toLowerCase();
      const matchesMethod = paymentMethodFilter === "all" || method === paymentMethodFilter;
      return matchesSearch && matchesMethod;
    }).slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }, [payments, paymentHistorySearch, paymentMethodFilter]);

  return (
    <div className="purchase-field">
      <label>{label}</label>
      <input type={type} min={min} step={step} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder || ""} />
    </div>
  );
}
