import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, RotateCcw, RefreshCw, AlertTriangle } from "lucide-react";
import {
  getCloudBranchSales,
  getCloudBranchSalesReturns,
  getCloudBranchProducts,
  getCloudSessionContext,
  commitSalesReturn,
  confirmSalesReturnRefund,
  createCloudIdempotencyKey
} from "./supabase.js";
import { getReturnableQuantity, getReturnLineAmounts, calculateReturnSettlement } from "./returnUtils.js";
import { summarizeRefundStatusTotals } from "./receiptBreakdownUtils.js";

const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const round = value => Number(Number(value || 0).toFixed(2));

export default function Returns({ branchId = "", branchIsDefault = false }) {
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [returns, setReturns] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [quantities, setQuantities] = useState({});
  const [reason, setReason] = useState("Customer return");
  const [restockReturnedItems, setRestockReturnedItems] = useState(true);
  const [message, setMessage] = useState("");
  const [operation, setOperation] = useState("return");
  const [replacementQuantities, setReplacementQuantities] = useState({});
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [saving, setSaving] = useState(false);
  const pendingKeys = useRef(new Map());

  const load = async () => {
    setCloudStatus("loading");
    try {
      const session = getCloudSessionContext();
      if (!session.online || !branchId) throw new Error("Online Supabase login aur active branch zaroori hai.");
      const [cloudSales, cloudReturns, cloudProducts] = await Promise.all([
        getCloudBranchSales(branchId),
        getCloudBranchSalesReturns(branchId),
        getCloudBranchProducts(branchId)
      ]);
      setSales(cloudSales);
      setReturns(cloudReturns);
      setProducts(cloudProducts);
      setCloudStatus("ready");
    } catch (error) {
      setSales([]);
      setReturns([]);
      setProducts([]);
      setCloudStatus("error");
      setMessage(error?.message || "Cloud return records load nahi ho sake.");
    }
  };

  useEffect(() => {
    let active = true;
    const refresh = async () => { if (active) await load(); };
    refresh();
    window.addEventListener("salesUpdated", refresh);
    window.addEventListener("returnsUpdated", refresh);
    return () => {
      active = false;
      window.removeEventListener("salesUpdated", refresh);
      window.removeEventListener("returnsUpdated", refresh);
    };
  }, [branchId]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...sales].reverse().filter(sale =>
      !term || String(sale.id || "").toLowerCase().includes(term) ||
      String(sale.customer || "").toLowerCase().includes(term) ||
      String(sale.customerPhone || "").toLowerCase().includes(term)
    );
  }, [sales, search]);

  const selected = sales.find(sale => String(sale.id) === selectedId);
  const selectedReturns = returns.filter(item => String(item.saleId) === selectedId);

  const confirmRefundPaid = async returnId => {
    if (cloudStatus !== "ready" || saving) return;
    const target = returns.find(item => String(item.id) === String(returnId));
    if (!target || target.refundStatus !== "pending_manual_refund" || !target.cloudReturnId) {
      setMessage("Pending cloud refund nahi mila. Latest records refresh karein.");
      await load();
      return;
    }
    const amount = Number(target.refundAmount || 0);
    if (!(amount > 0)) {
      setMessage("Refund amount valid nahi. Record update nahi kiya gaya.");
      return;
    }
    const confirmed = window.confirm(
      "Confirm karein ke Rs. " + money(amount) + " " +
      (target.refundMethod || "selected method") +
      " ke zariye customer ko waqai pay ho chuke hain? Sirf payment complete hone ke baad Yes karein."
    );
    if (!confirmed) return;
    const session = getCloudSessionContext();
    const payload = { branch_id: branchId, return_id: target.cloudReturnId };
    const keyRef = pendingKeys.current.get("refund:" + target.cloudReturnId) || createCloudIdempotencyKey();
    pendingKeys.current.set("refund:" + target.cloudReturnId, keyRef);
    setSaving(true);
    try {
      const result = await confirmSalesReturnRefund({
        businessId: session.businessId,
        idempotencyKey: keyRef,
        payload
      });
      if (!result?.success || !result?.ledger_entry_id) throw new Error("Cash ledger refund confirmation missing.");
      pendingKeys.current.delete("refund:" + target.cloudReturnId);
      await load();
      setMessage("Refund paid confirm ho gaya aur cash ledger mein outgoing entry post ho gayi.");
    } catch (error) {
      setMessage("Refund confirmation nahi mili: " + (error?.message || "Unknown error") + ". Retry safe hai.");
    } finally {
      setSaving(false);
    }
  };

  const pendingRefunds = returns.filter(item =>
    item.refundStatus === "pending_manual_refund" && Number(item.refundAmount || 0) > 0
  );
  const refundTotals = summarizeRefundStatusTotals(returns);

  const remainingQty = (sale, lineIndex) => getReturnableQuantity(sale.items?.[lineIndex]);

  const returnTotal = selected ? (selected.items || []).reduce((sum, item, index) => {
    const qty = Math.max(0, Math.min(remainingQty(selected, index), Number(quantities[index] || 0)));
    const lineQty = Number(item.quantity || 0);
    const unitNet = lineQty > 0
      ? Number(item.total ?? Number(item.price || 0) * lineQty) / lineQty
      : 0;
    return sum + unitNet * qty;
  }, 0) : 0;

  const styles = {
    panel: { background: "var(--card-bg, #fff)", border: "1px solid var(--border-color, #e5e7eb)", borderRadius: 13, padding: 16 },
    input: { width: "100%", boxSizing: "border-box", padding: 11, border: "1px solid #cbd5e1", borderRadius: 8, background: "var(--card-bg, #fff)", color: "inherit" },
    button: { padding: "10px 14px", border: 0, borderRadius: 8, background: "#172554", color: "#fff", fontWeight: 700, cursor: "pointer" },
    muted: { color: "var(--text-secondary, #64748b)", fontSize: 13 }
  };

  function processExchange() {
    if (!selected) return;
    const returnedItems = (selected.items || []).map((line, index) => ({
      lineIndex: index,
      name: line.name || "Product",
      productId: line.productId || null,
      code: line.code || "",
      restock: restockReturnedItems,
      ...getReturnLineAmounts(line, quantities[index])
    })).filter(item => item.quantity > 0);

    const replacementItems = products
      .filter(product => Number(replacementQuantities[product.id] || 0) > 0)
      .map(product => buildReplacementLine(product, Number(replacementQuantities[product.id])))
      .map(result => result.ok ? result.item : null);

    if (!returnedItems.length) { setMessage("Exchange ke liye returned item ki quantity select karein."); return; }
    if (!replacementItems.length || replacementItems.some(item => !item)) { setMessage("Replacement product aur valid quantity select karein."); return; }

    const latestSales = getBranchData("sales", branchId, [], branchIsDefault);
    const liveSale = latestSales.find(item => String(item.id) === selectedId);
    if (!liveSale) { setMessage("Original invoice nahi mili. Exchange save nahi hua."); return; }
    for (const item of returnedItems) {
      const line = liveSale.items?.[item.lineIndex];
      const available = Number(line?.quantity || 0) - Number(line?.returnedQuantity || 0);
      if (!line || item.quantity > available) {
        setMessage("Returned quantity invoice ki available quantity se zyada hai. Refresh karein.");
        load();
        return;
      }
    }

    const returnValue = round(returnedItems.reduce((sum, item) => sum + item.amount, 0));
    const replacementValue = round(replacementItems.reduce((sum, item) => sum + item.total, 0));
    const oldDue = Math.max(0, Number(liveSale.remaining || 0));
    const customerPays = round(Math.max(0, replacementValue - returnValue));
    let paymentReceived = 0;
    let paymentMethod = "Cash";
    if (customerPays > 0) {
      const answer = window.prompt("Customer se kitni payment receive hui? Maximum " + money(customerPays), String(customerPays));
      if (answer === null) return;
      paymentReceived = Number(answer);
      if (!Number.isFinite(paymentReceived) || paymentReceived < 0 || paymentReceived > customerPays) {
        setMessage("Received amount valid nahi. Exchange save nahi hua.");
        return;
      }
      if (paymentReceived > 0) {
        const method = window.prompt("Payment method: Cash / JazzCash / Easypaisa / Bank", "Cash");
        if (method === null) return;
        paymentMethod = method.trim() || "Cash";
      }
    }

    const latestProducts = getBranchData("products", branchId, [], branchIsDefault);
    const prepared = prepareExchange({
      sale: liveSale,
      products: latestProducts,
      returnedItems,
      replacementItems,
      paymentReceived,
      paymentMethod
    });
    if (!prepared.ok) {
      const messages = {
        insufficient_stock: "Replacement product ka stock available nahi.",
        duplicate: "Kisi product ka code duplicate hai; exchange safely process nahi ho sakta.",
        missing: "Product inventory mein nahi mili; exchange cancel kar diya.",
        invalid_quantity: "Product quantity invalid hai."
      };
      setMessage(messages[prepared.error] || "Exchange validation fail hui: " + prepared.error);
      return;
    }

    const now = new Date().toISOString();
    const exchangeReturn = {
      id: "RET-" + Date.now(),
      saleId: selectedId,
      customer: liveSale.customer || "Walk-in Customer",
      customerId: liveSale.customerId || null,
      items: returnedItems,
      restocked: restockReturnedItems,
      amount: returnValue,
      appliedToDue: round(Math.min(oldDue, returnValue)),
      refundAmount: 0,
      refundMethod: "",
      refundStatus: "not_required",
      reason: "Exchange",
      date: now,
      createdAt: now,
      exchangeId: prepared.exchange.id
    };
    const previous = {
      products: latestProducts,
      sales: latestSales,
      returns: getBranchData("sales_returns", branchId, [], branchIsDefault),
      exchanges: getBranchData("sales_exchanges", branchId, [], branchIsDefault),
      credits: getBranchData("customer_credits", branchId, [], branchIsDefault),
      movements: getBranchData(STOCK_MOVEMENTS_KEY, branchId, [], branchIsDefault)
    };
    const next = {
      products: prepared.products,
      sales: latestSales.map(item => String(item.id) === selectedId ? prepared.updatedSale : item),
      returns: [...previous.returns, exchangeReturn],
      exchanges: [...previous.exchanges, prepared.exchange],
      credits: prepared.customerCredit > 0 ? [...previous.credits, {
        id: "CR-" + Date.now(), saleId: selectedId, exchangeId: prepared.exchange.id,
        customerId: liveSale.customerId || null, customer: liveSale.customer || "Walk-in Customer",
        amount: prepared.customerCredit, remaining: prepared.customerCredit,
        type: "exchange_credit", date: now, status: "open"
      }] : previous.credits,
      movements: appendStockMovements(previous.movements, [
        ...buildStockMovementEntries(latestProducts, prepared.products, {
          movementType: "exchange",
          referenceId: prepared.exchange.id,
          referenceLabel: prepared.exchange.id,
          createdAt: now
        }),
        ...buildDamagedReturnEntries(returnedItems, {
          referenceId: prepared.exchange.id,
          referenceLabel: prepared.exchange.id,
          createdAt: now
        })
      ])
    };

    const transactionSave = saveBranchDataBatch([
      { key: "products", data: next.products },
      { key: "sales", data: next.sales },
      { key: "sales_returns", data: next.returns },
      { key: "sales_exchanges", data: next.exchanges },
      { key: "customer_credits", data: next.credits },
      { key: STOCK_MOVEMENTS_KEY, data: next.movements }
    ], branchId);
    if (!transactionSave.success) {
      setMessage(transactionSave.rollbackSucceeded
        ? "Exchange save nahi hua. Invoice, stock aur movement history purani halat mein hain."
        : "Critical storage issue: rollback confirm nahi hua. Dobara exchange enter na karein; invoice aur stock verify karein.");
      load();
      return;
    }

    setQuantities({});
    setReplacementQuantities({});
    setMessage("Exchange " + prepared.exchange.id + " save ho gaya. " +
      (paymentReceived > 0 ? money(paymentReceived) + " " + paymentMethod + " receive record hua. " : "") +
      (prepared.customerCredit > 0 ? "Customer credit " + money(prepared.customerCredit) + " create hua. " : "") +
      "Stock aur invoice update ho gaye. Yeh browser-local record hai.");
    setOperation("return");
    load();
    window.dispatchEvent(new Event("salesUpdated"));
    window.dispatchEvent(new Event("returnsUpdated"));
  }

  async function processReturn() {
    if (!selected || cloudStatus !== "ready" || saving) return;
    const chosen = (selected.items || []).map((item, index) => ({
      lineIndex: index,
      saleItemId: item.cloudSaleItemId,
      productId: item.productId || null,
      name: item.name || "Product",
      code: item.code || "",
      quantity: Math.max(0, Math.min(remainingQty(selected, index), Math.floor(Number(quantities[index] || 0)))),
      amount: getReturnLineAmounts(item, quantities[index]).amount
    })).filter(item => item.quantity > 0);

    if (!chosen.length || chosen.some(item => !item.saleItemId)) {
      setMessage("Cloud invoice line identity missing hai. Return safely process nahi ho sakta.");
      return;
    }
    const amount = round(chosen.reduce((sum, item) => sum + item.amount, 0));
    if (!(amount > 0)) {
      setMessage("Return amount zero ya invalid hai.");
      return;
    }
    const settlement = calculateReturnSettlement(selected, amount);
    if (!settlement.ok) {
      setMessage(settlement.error);
      return;
    }
    let refundMethod = "cash";
    if (settlement.refundAmount > 0) {
      const selectedMethod = window.prompt(
        "Refund amount " + money(settlement.refundAmount) + " hai. Refund method (Cash / JazzCash / Easypaisa / Bank):",
        "Cash"
      );
      if (selectedMethod === null) return;
      refundMethod = selectedMethod.trim().toLowerCase() || "cash";
    }
    const allowedMethods = ["cash", "jazzcash", "easypaisa", "bank", "card", "other"];
    if (!allowedMethods.includes(refundMethod)) {
      setMessage("Refund method Cash, JazzCash, Easypaisa, Bank, Card ya Other hona chahiye.");
      return;
    }
    const session = getCloudSessionContext();
    if (!session.online || !session.businessId || !selected.cloudSaleId) {
      setMessage("Cloud invoice session ya original invoice ID missing hai.");
      return;
    }
    const payload = {
      branch_id: branchId,
      sale_id: selected.cloudSaleId,
      reason: reason.trim() || "Customer return",
      restock: Boolean(restockReturnedItems),
      refund_method: refundMethod,
      items: chosen.map(item => ({
        sale_item_id: item.saleItemId,
        quantity: item.quantity
      }))
    };
    const fingerprint = JSON.stringify(payload);
    let key = pendingKeys.current.get("return:" + fingerprint);
    if (!key) {
      try { key = createCloudIdempotencyKey(); }
      catch (error) { setMessage(error?.message || "Secure return key generate nahi hui."); return; }
      pendingKeys.current.set("return:" + fingerprint, key);
    }
    setSaving(true);
    try {
      const result = await commitSalesReturn({
        businessId: session.businessId,
        idempotencyKey: key,
        payload
      });
      if (!result?.success || !result?.return_id) {
        throw new Error("Database ne return confirmation return nahi ki.");
      }
      pendingKeys.current.delete("return:" + fingerprint);
      setQuantities({});
      setSelectedId("");
      await load();
      setMessage("Return " + result.return_number + " cloud mein save ho gaya. " +
        (Number(result.refund_amount || 0) > 0
          ? "Refund " + money(result.refund_amount) + " pending payout hai; payout ke baad Mark as Paid karein."
          : "Invoice due adjust ho gaya.") +
        (result.restocked ? " Stock automatically restore ho gaya." : " Returned stock damaged/non-resalable mark hua."));
      window.dispatchEvent(new Event("salesUpdated"));
      window.dispatchEvent(new Event("returnsUpdated"));
    } catch (error) {
      setMessage("Cloud return confirmation nahi mili: " + (error?.message || "Unknown error") + ". Retry same request idempotently karega.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <header>
        <h2 style={{ margin: 0 }}>Sales Returns & Exchanges</h2>
        <p style={styles.muted}>Original invoice se item return karein, stock restore karein aur customer balance adjust karein.</p>
      </header>

      <section style={styles.panel}>
        <h3 style={{ marginTop: 0 }}>Pending Customer Refunds</h3>
        <p style={styles.muted}>Payment waqai complete hone ke baad hi “Mark as Paid” karein. Is se local refund record update hoga; cash drawer ya bank account automatically update nahi hota.</p>
        {pendingRefunds.length === 0 ? <p style={styles.muted}>Koi pending refund nahi.</p> : (
          <div style={{ display: "grid", gap: 10 }}>
            {pendingRefunds.map(item => (
              <div key={item.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, borderTop: "1px solid var(--border-color, #e5e7eb)", paddingTop: 10 }}>
                <div>
                  <strong>{item.id}</strong>
                  <div style={styles.muted}>Invoice: {item.saleId} · {item.customer || "Customer"} · {item.refundMethod || "Method not set"}</div>
                  <strong>{money(item.refundAmount)}</strong>
                </div>
                <button type="button" disabled={cloudStatus !== "ready" || saving} onClick={() => confirmRefundPaid(item.id)} style={{ border: 0, borderRadius: 8, padding: "9px 12px", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                  Mark as Paid
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div style={{ ...styles.panel, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
        <div><div style={styles.muted}>Return Records</div><strong style={{ fontSize: 22 }}>{returns.length}</strong></div>
        <div><div style={styles.muted}>Total Returned Value</div><strong style={{ fontSize: 22 }}>{money(returns.reduce((sum, item) => sum + Number(item.amount || 0), 0))}</strong></div>
        <div><div style={styles.muted}>Paid Customer Refunds</div><strong style={{ fontSize: 22 }}>{money(refundTotals.paid)}</strong></div>
        <div><div style={styles.muted}>Pending Customer Refunds</div><strong style={{ fontSize: 22 }}>{money(refundTotals.pending)}</strong></div>
      </div>

      <section style={styles.panel}>
        <h3 style={{ marginTop: 0 }}>1. Find Original Invoice</h3>
        <div style={{ position: "relative" }}>
          <Search size={17} style={{ position: "absolute", left: 11, top: 12, color: "#64748b" }} />
          <input style={{ ...styles.input, paddingLeft: 36 }} value={search} onChange={event => setSearch(event.target.value)} placeholder="Invoice number, customer name ya phone..." />
        </div>
        <div style={{ display: "grid", gap: 8, marginTop: 12, maxHeight: 260, overflowY: "auto" }}>
          {filtered.map(sale => (
            <button key={sale.id} onClick={() => { setSelectedId(String(sale.id)); setQuantities({}); setMessage(""); }} style={{ textAlign: "left", padding: 12, borderRadius: 9, border: selectedId === String(sale.id) ? "2px solid #2563eb" : "1px solid #e2e8f0", background: "var(--card-bg, #fff)", color: "inherit", cursor: "pointer" }}>
              <strong>{sale.id}</strong> · {sale.customer || "Walk-in Customer"}
              <div style={styles.muted}>Invoice total: {money(sale.total)} · Due: {money(sale.remaining)} · Returned: {money(sale.returnedTotal)}</div>
            </button>
          ))}
          {!filtered.length && <p style={styles.muted}>No matching invoices found.</p>}
        </div>
      </section>

      {selected && (
        <section style={styles.panel}>
          <h3 style={{ marginTop: 0 }}>2. Select Items — {selected.id}</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0 16px" }}>
            <button type="button" style={{ ...styles.button, background: operation === "return" ? "#172554" : "#64748b" }} onClick={() => { setOperation("return"); setReplacementQuantities({}); setMessage(""); }}>Return only</button>
            <button type="button" disabled title="Cloud exchange workflow is being prepared; local exchange is disabled to prevent stock mismatch." style={{ ...styles.button, background: "#64748b", opacity: 0.55, cursor: "not-allowed" }}>Exchange (Cloud pending)</button>
          </div>
          <p style={styles.muted}>Returned quantity pehle deduct hoti hai. Sirf remaining sold quantity return ho sakti hai.</p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
              <thead><tr>{["Product","Sold","Already Returned","Available","Return Qty","Return Value"].map(label => <th key={label} style={{ textAlign: "left", padding: 9, borderBottom: "1px solid #e2e8f0" }}>{label}</th>)}</tr></thead>
              <tbody>
                {(selected.items || []).map((item, index) => {
                  const available = remainingQty(selected, index);
                  const qty = Math.max(0, Math.min(available, Math.floor(Number(quantities[index] || 0))));
                  const unit = Number(item.quantity || 0) > 0 ? Number(item.total ?? Number(item.price || 0) * Number(item.quantity || 0)) / Number(item.quantity) : 0;
                  return <tr key={index}>
                    <td style={{ padding: 9, borderBottom: "1px solid #e2e8f0" }}>{item.name}<div style={styles.muted}>{item.code}</div></td>
                    <td style={{ padding: 9 }}>{item.quantity}</td>
                    <td style={{ padding: 9 }}>{item.returnedQuantity || 0}</td>
                    <td style={{ padding: 9 }}>{available}</td>
                    <td style={{ padding: 9 }}><input aria-label={"Return quantity " + item.name} type="number" min="0" max={available} step="1" disabled={!available} value={quantities[index] || ""} onChange={event => setQuantities(old => ({ ...old, [index]: event.target.value }))} style={{ ...styles.input, width: 82, padding: 7 }} /></td>
                    <td style={{ padding: 9 }}>{money(unit * qty)}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 14, fontWeight: 600 }}>
            <input type="checkbox" checked={restockReturnedItems} onChange={event => setRestockReturnedItems(event.target.checked)} />
            Returned items resalable hain — stock mein wapas add karein
          </label>
          <p style={styles.muted}>Damaged ya unsellable items ke liye checkbox off karein. Aisi items stock mein add nahi hongi.</p>
          <label style={{ display: "grid", gap: 6, marginTop: 14, maxWidth: 420 }}>Return reason
            <select style={styles.input} value={reason} onChange={event => { const nextReason = event.target.value; setReason(nextReason); if (nextReason === "Damaged item") setRestockReturnedItems(false); }}>
              <option>Customer return</option><option>Damaged item</option><option>Wrong item supplied</option><option>Exchange</option><option>Other</option>
            </select>
          </label>
          <div style={{ marginTop: 16, padding: 14, borderRadius: 9, background: "var(--surface-secondary, #f8fafc)" }}>
            <div style={styles.muted}>Return value</div><strong style={{ fontSize: 24 }}>{money(returnTotal)}</strong>
            <p style={styles.muted}>Return value pehle invoice outstanding se adjust hoga. Agar return value due se zyada ho, baqi paid amount customer ko refund record hoga.</p>
            {operation === "exchange" && (
              <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
                <h4 style={{ margin: 0 }}>Replacement products</h4>
                <p style={styles.muted}>Available inventory se replacement item aur quantity select karein. Current sale price use hogi.</p>
                {products.filter(product => Number(product.quantity || 0) > 0).map(product => (
                  <div key={product.id || product.code} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 100px", gap: 10, alignItems: "center", borderTop: "1px solid #e2e8f0", paddingTop: 9 }}>
                    <div><strong>{product.name}</strong><div style={styles.muted}>{product.code || "No code"} · {money(product.sale ?? product.salePrice ?? product.price)} each · Stock {product.quantity}</div></div>
                    <input aria-label={"Replacement quantity " + product.name} type="number" min="0" max={product.quantity} step="1" value={replacementQuantities[product.id] || ""} onChange={event => setReplacementQuantities(old => ({ ...old, [product.id]: event.target.value }))} style={{ ...styles.input, padding: 8 }} />
                  </div>
                ))}
                <div style={{ padding: 10, borderRadius: 8, background: "var(--surface-secondary, #f8fafc)" }}>
                  <strong>Replacement total: {money(products.reduce((sum, product) => {
                    const qty = Math.max(0, Math.floor(Number(replacementQuantities[product.id] || 0)));
                    return sum + qty * Number(product.sale ?? product.salePrice ?? product.price ?? 0);
                  }, 0))}</strong>
                  <p style={styles.muted}>Returned value pehle purane invoice ke due ko adjust karegi. Baqi replacement difference receive hoga; extra value customer credit banegi.</p>
                </div>
              </div>
            )}
            {operation === "return" ? (
              <button style={styles.button} onClick={processReturn} disabled={returnTotal <= 0 || cloudStatus !== "ready" || saving}><RotateCcw size={16} style={{ verticalAlign: "middle", marginRight: 6 }}/>Confirm Return</button>
            ) : (
              <button style={{ ...styles.button, background: "#0f766e" }} onClick={processExchange} disabled={returnTotal <= 0}><RefreshCw size={16} style={{ verticalAlign: "middle", marginRight: 6 }}/>Confirm Exchange</button>
            )}
          </div>
          {selectedReturns.length > 0 && <div style={{ marginTop: 18 }}>
            <h4>Previous returns for this invoice</h4>
            {selectedReturns.map(item => <div key={item.id} style={{ padding: 9, borderTop: "1px solid #e2e8f0" }}><strong>{item.id}</strong> · {money(item.amount)} · {new Date(item.date).toLocaleString()}<div style={styles.muted}>{item.reason} · Refund {money(item.refundAmount)} · {item.refundMethod || "—"} · {item.refundStatus === "pending_manual_refund" ? "Pending manual payout" : "No refund"} · Due adjustment {money(item.appliedToDue)}</div></div>)}
          </div>}
        </section>
      )}

      {message && <div role="status" style={{ ...styles.panel, color: message.includes("save nahi") || message.includes("fail") || message.includes("valid nahi") ? "#b91c1c" : "#166534" }}>{message}</div>}
      <div style={{ ...styles.panel, display: "flex", alignItems: "center", gap: 10 }}>
        <AlertTriangle size={19} color={cloudStatus === "ready" ? "#0f766e" : "#b45309"}/>
        <span style={styles.muted}>{cloudStatus === "ready" ? "Supabase connected • Return history, invoice adjustments and stock restoration are cloud transactions. Refund ledger posts only after actual payout confirmation. Cloud exchange workflow remains disabled." : cloudStatus === "loading" ? "Cloud invoice and return history loading..." : "Cloud return records unavailable. Return/refund actions disabled. " + (message || "")}</span>
        <button style={{ ...styles.button, marginLeft: "auto" }} onClick={load} disabled={saving}><RefreshCw size={15}/> Refresh</button>
      </div>
    </div>
  );
}
