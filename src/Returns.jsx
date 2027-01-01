import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, RotateCcw, RefreshCw, AlertTriangle } from "lucide-react";
import {
  getCloudBranchSales,
  getCloudBranchSalesReturns,
  getCloudBranchProducts,
  getCloudBranchSalesExchanges,
  getCloudSessionContext,
  commitSalesExchange,
  commitSalesReturn,
  confirmSalesReturnRefund,
  createCloudIdempotencyKey
} from "./supabase.js";
import { getReturnableQuantity, getReturnLineAmounts, calculateReturnSettlement } from "./returnUtils.js";
import { summarizeRefundStatusTotals } from "./receiptBreakdownUtils.js";
import { buildCsv } from "./csvExportUtils.js";

const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const round = value => Number(Number(value || 0).toFixed(2));

export default function Returns({ branchId = "", branchIsDefault = false, canCreateReturn = false, canConfirmRefundPayout = false, canCreateExchange = false }) {
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [returns, setReturns] = useState([]);
  const [exchanges, setExchanges] = useState([]);
  const [mode, setMode] = useState("return");
  const [replacementProductId, setReplacementProductId] = useState("");
  const [replacementQuantity, setReplacementQuantity] = useState("1");
  const [exchangePayment, setExchangePayment] = useState("");
  const [exchangePaymentMethod, setExchangePaymentMethod] = useState("cash");
  const [search, setSearch] = useState("");
  const [returnHistorySearch, setReturnHistorySearch] = useState("");
  const [returnHistoryStatus, setReturnHistoryStatus] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [quantities, setQuantities] = useState({});
  const [reason, setReason] = useState("Customer return");
  const [restockReturnedItems, setRestockReturnedItems] = useState(true);
  const [message, setMessage] = useState("");
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [saving, setSaving] = useState(false);
  const pendingKeys = useRef(new Map());
  const loadSequence = useRef(0);

  useEffect(() => {
    if (mode === "return" && !canCreateReturn && canCreateExchange) setMode("exchange");
    else if (mode === "exchange" && !canCreateExchange && canCreateReturn) setMode("return");
  }, [mode, canCreateReturn, canCreateExchange]);

  const load = async () => {
    const requestId = ++loadSequence.current;
    setCloudStatus("loading");
    try {
      const session = getCloudSessionContext();
      if (!session.online || !branchId) throw new Error("Online Supabase login aur active branch zaroori hai.");
      const [cloudSales, cloudReturns, cloudProducts, cloudExchanges] = await Promise.all([
        getCloudBranchSales(branchId),
        getCloudBranchSalesReturns(branchId),
        getCloudBranchProducts(branchId),
        getCloudBranchSalesExchanges(branchId)
      ]);
      if (requestId !== loadSequence.current) return;
      setSales(cloudSales);
      setReturns(cloudReturns);
      setProducts(cloudProducts);
      setExchanges(cloudExchanges);
      setCloudStatus("ready");
    } catch (error) {
      if (requestId !== loadSequence.current) return;
      setSales([]);
      setReturns([]);
      setProducts([]);
      setExchanges([]);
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
      // Invalidate any in-flight cloud read when the branch workspace unmounts
      // or changes, so an old response cannot update a retired Returns screen.
      loadSequence.current += 1;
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
  const selectedExchanges = exchanges.filter(item => String(item.saleId) === selectedId);
  const replacementProduct = products.find(item => String(item.id) === String(replacementProductId));
  const replacementTotal = replacementProduct
    ? round(Number(replacementProduct.sale || replacementProduct.sale_price || 0) * Math.max(0, Number(replacementQuantity || 0)))
    : 0;
  const confirmRefundPaid = async returnId => {
    if (!canConfirmRefundPayout) { setMessage("Refund payout confirm karne ki permission nahi di gayi."); return; }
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

  const visibleReturns = useMemo(() => {
    const term = returnHistorySearch.trim().toLowerCase();
    return returns.filter(item => {
      const status = String(item.refundStatus || "").toLowerCase();
      const paid = ["paid", "refunded", "completed", "posted"].includes(status);
      const pending = status === "pending_manual_refund" && Number(item.refundAmount || 0) > 0;
      const matchesStatus = returnHistoryStatus === "all" ||
        (returnHistoryStatus === "pending" && pending) ||
        (returnHistoryStatus === "paid" && paid) ||
        (returnHistoryStatus === "no-refund" && Number(item.refundAmount || 0) <= 0);
      const matchesSearch = !term || [
        item.id, item.saleId, item.customer, item.date, item.refundMethod, item.refundStatus
      ].some(value => String(value ?? "").toLowerCase().includes(term));
      return matchesStatus && matchesSearch;
    }).slice().sort((a, b) => new Date(b.date || b.createdAt || 0).getTime() - new Date(a.date || a.createdAt || 0).getTime());
  }, [returns, returnHistorySearch, returnHistoryStatus]);

  function exportVisibleReturns() {
    if (cloudStatus !== "ready" || !visibleReturns.length) return;
    const rows = [
      ["Return Date", "Return ID", "Invoice", "Customer", "Returned Amount (PKR)", "Refund Amount (PKR)", "Refund Method", "Refund Status", "Restocked"],
      ...visibleReturns.map(item => [
        item.date || item.createdAt || "", item.id || "", item.saleId || "", item.customer || "",
        Number(item.amount || 0), Number(item.refundAmount || 0), item.refundMethod || "",
        item.refundStatus || "not_applicable", item.restocked ? "Yes" : "No"
      ])
    ];
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const dateLabel = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-sales-returns-" + (branchId || "branch") + "-" + dateLabel + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const remainingQty = (sale, lineIndex) => getReturnableQuantity(sale.items?.[lineIndex]);

  const returnTotal = selected ? (selected.items || []).reduce((sum, item, index) => {
    const qty = Math.max(0, Math.min(remainingQty(selected, index), Math.round(Number(quantities[index] || 0) * 1000) / 1000));
    const lineQty = Number(item.quantity || 0);
    const unitNet = lineQty > 0
      ? Number(item.total ?? Number(item.price || 0) * lineQty) / lineQty
      : 0;
    return sum + unitNet * qty;
  }, 0) : 0;

  const returnedQtyTotal = (selected?.items || []).reduce((sum, item, index) =>
    sum + Math.max(0, Math.min(remainingQty(selected, index), Math.round(Number(quantities[index] || 0) * 1000) / 1000)), 0);
  const exchangeDue = selected
    ? round(Math.max(0, Number(selected.remaining || 0) + replacementTotal - returnTotal))
    : 0;

  const styles = {
    panel: { background: "var(--card-bg, #fff)", border: "1px solid var(--border-color, #e5e7eb)", borderRadius: 13, padding: 16 },
    input: { width: "100%", boxSizing: "border-box", padding: 11, border: "1px solid #cbd5e1", borderRadius: 8, background: "var(--card-bg, #fff)", color: "inherit" },
    button: { padding: "10px 14px", border: 0, borderRadius: 8, background: "#172554", color: "#fff", fontWeight: 700, cursor: "pointer" },
    muted: { color: "var(--text-secondary, #64748b)", fontSize: 13 }
  };

  async function processReturn() {
    if (!canCreateReturn) { setMessage("Sales return create karne ki permission nahi di gayi."); return; }
    if (!selected || cloudStatus !== "ready" || saving) return;
    const chosen = (selected.items || []).map((item, index) => ({
      lineIndex: index,
      saleItemId: item.cloudSaleItemId,
      productId: item.productId || null,
      name: item.name || "Product",
      code: item.code || "",
      quantity: Math.max(0, Math.min(remainingQty(selected, index), Math.round(Number(quantities[index] || 0) * 1000) / 1000)),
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
    const settlement = calculateReturnSettlement(selected, amount, { hasPriorReturns: selectedReturns.some(item => Number(item.refundAmount || 0) > 0) });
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

  async function processExchange() {
    if (!canCreateExchange) { setMessage("Sales exchange create karne ki permission nahi di gayi."); return; }
    if (!selected || cloudStatus !== "ready" || saving) return;
    const returned = (selected.items || []).map((item, index) => ({
      sale_item_id: item.cloudSaleItemId,
      quantity: Math.max(0, Math.min(remainingQty(selected, index), Math.round(Number(quantities[index] || 0) * 1000) / 1000))
    })).filter(item => item.quantity > 0);
    if (!returned.length || returned.some(item => !item.sale_item_id)) {
      setMessage("Exchange ke liye original invoice ki returned item quantity select karein.");
      return;
    }
    if (!replacementProduct || Number(replacementQuantity) <= 0 || Math.round(Number(replacementQuantity) * 1000) / 1000 !== Number(replacementQuantity)) {
      setMessage("Replacement quantity 0.001 se 999999 tak aur maximum 3 decimal places honi chahiye.");
      return;
    }
    if (Number(replacementProduct.quantity || 0) < Number(replacementQuantity)) {
      setMessage("Replacement item ka stock available nahi.");
      return;
    }
    if (replacementTotal <= 0) {
      setMessage("Replacement item value valid nahi.");
      return;
    }
    const payment = Number(exchangePayment || 0);
    if (!Number.isFinite(payment) || payment < 0 || payment > exchangeDue) {
      setMessage("Received amount exchange due se zyada nahi ho sakta.");
      return;
    }
    if (round(payment) !== payment) {
      setMessage("Payment amount maximum 2 decimal places tak enter karein.");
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
      reason: "Customer exchange",
      payment_received: payment,
      payment_method: exchangePaymentMethod,
      returned_items: returned,
      replacement_items: [{ product_id: replacementProduct.id, quantity: Number(replacementQuantity) }]
    };
    const fingerprint = JSON.stringify(payload);
    let key = pendingKeys.current.get("exchange:" + fingerprint);
    if (!key) {
      try { key = createCloudIdempotencyKey(); }
      catch (error) { setMessage(error?.message || "Secure exchange key generate nahi hui."); return; }
      pendingKeys.current.set("exchange:" + fingerprint, key);
    }
    setSaving(true);
    try {
      const result = await commitSalesExchange({
        businessId: session.businessId,
        idempotencyKey: key,
        payload
      });
      if (!result?.success || !result?.exchange_id) {
        throw new Error("Database ne exchange confirmation return nahi ki.");
      }
      pendingKeys.current.delete("exchange:" + fingerprint);
      setQuantities({});
      setReplacementProductId("");
      setReplacementQuantity("1");
      setExchangePayment("");
      setSelectedId("");
      await load();
      setMessage("Exchange " + result.exchange_number + " cloud mein save ho gaya. " +
        "Customer payment: " + money(result.payment_received) + ". " +
        (Number(result.customer_credit || 0) > 0
          ? "Store credit issue: " + money(result.customer_credit) + "."
          : "Store credit issue nahi hua.") +
        " Invoice due: " + money(result.remaining) + ". Returned/replacement stock aur invoice ek transaction mein update hue.");
      window.dispatchEvent(new Event("salesUpdated"));
      window.dispatchEvent(new Event("returnsUpdated"));
    } catch (error) {
      setMessage("Cloud exchange confirmation nahi mili: " + (error?.message || "Unknown error") + ". Retry same request idempotently karega.");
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
        <p style={styles.muted}>Payment waqai complete hone ke baad hi “Mark as Paid” karein. Confirmation se refund status aur branch Cash Ledger ki outgoing entry ek hi cloud transaction mein update hoti hai.</p>
        {pendingRefunds.length === 0 ? <p style={styles.muted}>Koi pending refund nahi.</p> : (
          <div style={{ display: "grid", gap: 10 }}>
            {pendingRefunds.map(item => (
              <div key={item.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, borderTop: "1px solid var(--border-color, #e5e7eb)", paddingTop: 10 }}>
                <div>
                  <strong>{item.id}</strong>
                  <div style={styles.muted}>Invoice: {item.saleId} · {item.customer || "Customer"} · {item.refundMethod || "Method not set"}</div>
                  <strong>{money(item.refundAmount)}</strong>
                </div>
                {canConfirmRefundPayout && <button type="button" disabled={cloudStatus !== "ready" || saving} onClick={() => confirmRefundPaid(item.id)} style={{ border: 0, borderRadius: 8, padding: "9px 12px", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                  Mark as Paid
                </button>}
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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: 0 }}>Return History ({visibleReturns.length} shown / {returns.length} total)</h3>
            <p style={{ ...styles.muted, marginBottom: 0 }}>Read-only history for the selected branch.</p>
          </div>
          <button type="button" onClick={exportVisibleReturns} disabled={cloudStatus !== "ready" || !visibleReturns.length} style={{ ...styles.button, opacity: cloudStatus === "ready" && visibleReturns.length ? 1 : 0.55 }}>Export Visible CSV</button>
        </div>
        {cloudStatus === "ready" && returns.length > 0 && <div style={{ display: "grid", gridTemplateColumns: "minmax(220px,1fr) minmax(150px,220px)", gap: 10, marginTop: 12 }}>
          <input aria-label="Search return history" style={styles.input} value={returnHistorySearch} onChange={event => setReturnHistorySearch(event.target.value)} placeholder="Search invoice, customer, date, method or ID..." />
          <select aria-label="Filter return history by refund status" style={styles.input} value={returnHistoryStatus} onChange={event => setReturnHistoryStatus(event.target.value)}>
            <option value="all">All returns</option><option value="pending">Pending refund</option><option value="paid">Refund paid</option><option value="no-refund">No cash refund</option>
          </select>
        </div>}
        {cloudStatus === "loading" ? <p style={styles.muted}>Return history loading...</p> : cloudStatus !== "ready" ? <p style={styles.muted}>Cloud data ready hone par return history yahan show hogi.</p> : returns.length === 0 ? <p style={styles.muted}>Is branch mein abhi koi return record nahi.</p> : visibleReturns.length === 0 ? <p style={styles.muted}>Search/filter ke mutabiq koi return record nahi mila.</p> : (
          <div style={{ overflowX: "auto", marginTop: 12 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760, fontSize: 13 }}>
              <thead><tr>{["Date", "Invoice", "Customer", "Returned", "Refund", "Refund Status", "Restocked"].map(label => <th key={label} style={{ textAlign: "left", padding: 9, borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>{label}</th>)}</tr></thead>
              <tbody>{visibleReturns.map(item => <tr key={item.id}>
                <td style={{ padding: 9, borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>{item.date ? new Date(item.date).toLocaleDateString("en-PK") : "—"}</td>
                <td style={{ padding: 9, borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>{item.saleId || "—"}</td>
                <td style={{ padding: 9, borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>{item.customer || "Walk-in Customer"}</td>
                <td style={{ padding: 9, borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>{money(item.amount)}</td>
                <td style={{ padding: 9, borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>{money(item.refundAmount)}</td>
                <td style={{ padding: 9, borderBottom: "1px solid var(--border-color, #e5e7eb)", textTransform: "capitalize" }}>{String(item.refundStatus || "No refund").replace(/_/g, " ")}</td>
                <td style={{ padding: 9, borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>{item.restocked ? "Yes" : "No"}</td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
      </section>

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
            {canCreateReturn && <button type="button" onClick={() => setMode("return")} style={{ ...styles.button, background: mode === "return" ? "#172554" : "#64748b" }}>Cloud Return</button>}
            {canCreateExchange && <button type="button" onClick={() => setMode("exchange")} style={{ ...styles.button, background: mode === "exchange" ? "#0f766e" : "#64748b" }}>Cloud Exchange</button>}
            {!canCreateReturn && !canCreateExchange && <p style={styles.muted}>Aap ko Return ya Exchange create karne ki permission nahi di gayi. History read-only hai.</p>}
          </div>
          <p style={styles.muted}>Returned quantity pehle deduct hoti hai. Sirf remaining sold quantity return/exchange ho sakti hai.</p>
          {mode === "exchange" && canCreateExchange && (
            <div style={{ display: "grid", gap: 12, marginBottom: 16, padding: 14, border: "1px solid #99f6e4", borderRadius: 10 }}>
              <strong>Replacement item</strong>
              <label style={{ display: "grid", gap: 6 }}>Product
                <select style={styles.input} value={replacementProductId} onChange={event => setReplacementProductId(event.target.value)}>
                  <option value="">Select replacement product</option>
                  {products.filter(item => Number(item.quantity || 0) > 0).map(item => (
                    <option key={item.id} value={item.id}>{item.name} · Stock {item.quantity} · {money(item.sale || item.sale_price)}</option>
                  ))}
                </select>
              </label>
              <label style={{ display: "grid", gap: 6, maxWidth: 180 }}>Replacement quantity
                <input style={styles.input} type="number" min="0.001" max="999999" step="0.001" value={replacementQuantity} onChange={event => setReplacementQuantity(event.target.value)} />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10 }}>
                <div><span style={styles.muted}>Return value</span><strong style={{ display: "block" }}>{money(returnTotal)}</strong></div>
                <div><span style={styles.muted}>Replacement value</span><strong style={{ display: "block" }}>{money(replacementTotal)}</strong></div>
                <div><span style={styles.muted}>Amount customer owes</span><strong style={{ display: "block" }}>{money(exchangeDue)}</strong></div>
              </div>
              <label style={{ display: "grid", gap: 6, maxWidth: 240 }}>Payment received now
                <input style={styles.input} type="number" min="0" max={exchangeDue} step="0.01" value={exchangePayment} onChange={event => setExchangePayment(event.target.value)} placeholder="0.00" />
              </label>
              <label style={{ display: "grid", gap: 6, maxWidth: 240 }}>Payment method
                <select style={styles.input} value={exchangePaymentMethod} onChange={event => setExchangePaymentMethod(event.target.value)}>
                  <option value="cash">Cash</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option><option value="bank">Bank</option><option value="card">Card</option><option value="other">Other</option>
                </select>
              </label>
              <p style={styles.muted}>Excess return value, agar ho, customer ke cloud Store Credit mein issue hogi. Extra payment Cash Ledger mein record hogi. Dono stock updates aur invoice adjustment ek transaction mein honge.</p>
              <button type="button" style={{ ...styles.button, background: "#0f766e" }} onClick={processExchange} disabled={!returnedQtyTotal || !replacementProduct || exchangeDue < 0 || cloudStatus !== "ready" || saving}>
                {saving ? "Saving..." : "Confirm Cloud Exchange"}
              </button>
            </div>
          )}
          {mode === "return" && canCreateReturn && <p style={styles.muted}>Return mode: refund/due adjustment is handled separately.</p>}
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
              <thead><tr>{["Product","Sold","Already Returned","Available","Return Qty","Return Value"].map(label => <th key={label} style={{ textAlign: "left", padding: 9, borderBottom: "1px solid #e2e8f0" }}>{label}</th>)}</tr></thead>
              <tbody>
                {(selected.items || []).map((item, index) => {
                  const available = remainingQty(selected, index);
                  const qty = Math.max(0, Math.min(available, Math.round(Number(quantities[index] || 0) * 1000) / 1000));
                  const unit = Number(item.quantity || 0) > 0 ? Number(item.total ?? Number(item.price || 0) * Number(item.quantity || 0)) / Number(item.quantity) : 0;
                  return <tr key={index}>
                    <td style={{ padding: 9, borderBottom: "1px solid #e2e8f0" }}>{item.name}<div style={styles.muted}>{item.code}</div></td>
                    <td style={{ padding: 9 }}>{item.quantity}</td>
                    <td style={{ padding: 9 }}>{item.returnedQuantity || 0}</td>
                    <td style={{ padding: 9 }}>{available}</td>
                    <td style={{ padding: 9 }}><input aria-label={"Return quantity " + item.name} type="number" min="0" max={available} step="0.001" disabled={!available || (mode === "return" ? !canCreateReturn : !canCreateExchange)} value={quantities[index] || ""} onChange={event => setQuantities(old => ({ ...old, [index]: event.target.value }))} style={{ ...styles.input, width: 82, padding: 7 }} /></td>
                    <td style={{ padding: 9 }}>{money(unit * qty)}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>

          {mode === "return" && canCreateReturn && <label style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 14, fontWeight: 600 }}>
            <input type="checkbox" checked={restockReturnedItems} onChange={event => setRestockReturnedItems(event.target.checked)} />
            Returned items resalable hain — stock mein wapas add karein
          </label>}
          {mode === "return" && canCreateReturn && <p style={styles.muted}>Damaged ya unsellable items ke liye checkbox off karein. Aisi items stock mein add nahi hongi.</p>}
          {mode === "return" && canCreateReturn && <label style={{ display: "grid", gap: 6, marginTop: 14, maxWidth: 420 }}>Return reason
            <select style={styles.input} value={reason} onChange={event => { const nextReason = event.target.value; setReason(nextReason); if (nextReason === "Damaged item") setRestockReturnedItems(false); }}>
              <option>Customer return</option><option>Damaged item</option><option>Wrong item supplied</option><option>Exchange</option><option>Other</option>
            </select>
          </label>}
          {mode === "return" && canCreateReturn && <div style={{ marginTop: 16, padding: 14, borderRadius: 9, background: "var(--surface-secondary, #f8fafc)" }}>
            <div style={styles.muted}>Return value</div><strong style={{ fontSize: 24 }}>{money(returnTotal)}</strong>
            <p style={styles.muted}>Return value pehle invoice outstanding se adjust hoga. Agar return value due se zyada ho, baqi paid amount customer ko refund record hoga.</p>
            <button style={styles.button} onClick={processReturn} disabled={returnTotal <= 0 || cloudStatus !== "ready" || saving}><RotateCcw size={16} style={{ verticalAlign: "middle", marginRight: 6 }}/>{saving ? "Saving..." : "Confirm Cloud Return"}</button>
          </div>}
          {selectedReturns.length > 0 && <div style={{ marginTop: 18 }}>
            <h4>Previous returns for this invoice</h4>
            {selectedReturns.map(item => <div key={item.id} style={{ padding: 9, borderTop: "1px solid #e2e8f0" }}><strong>{item.id}</strong> · {money(item.amount)} · {new Date(item.date).toLocaleString()}<div style={styles.muted}>{item.reason} · Refund {money(item.refundAmount)} · {item.refundMethod || "—"} · {item.refundStatus === "pending_manual_refund" ? "Pending manual payout" : "No refund"} · Due adjustment {money(item.appliedToDue)}</div></div>)}
          </div>}
          {selectedExchanges.length > 0 && <div style={{ marginTop: 18 }}>
            <h4>Previous exchanges for this invoice</h4>
            {selectedExchanges.map(item => <div key={item.id} style={{ padding: 9, borderTop: "1px solid #e2e8f0" }}>
              <strong>{item.exchangeNumber}</strong> · {money(item.returnValue)} returned / {money(item.replacementValue)} replacement
              <div style={styles.muted}>Paid {money(item.paymentReceived)} · Store credit {money(item.customerCredit)} · New due {money(item.newDue)} · {new Date(item.date).toLocaleString()}</div>
            </div>)}
          </div>}
        </section>
      )}

      {message && <div role="status" style={{ ...styles.panel, color: message.includes("save nahi") || message.includes("fail") || message.includes("valid nahi") ? "#b91c1c" : "#166534" }}>{message}</div>}
      <div style={{ ...styles.panel, display: "flex", alignItems: "center", gap: 10 }}>
        <AlertTriangle size={19} color={cloudStatus === "ready" ? "#0f766e" : "#b45309"}/>
        <span style={styles.muted}>{cloudStatus === "ready" ? "Supabase connected • Return history, invoice adjustments and stock restoration are cloud transactions. Refund ledger posts only after actual payout confirmation. Cloud returns and exchanges are atomic database transactions." : cloudStatus === "loading" ? "Cloud invoice and return history loading..." : "Cloud return records unavailable. Return/refund actions disabled. " + (message || "")}</span>
        <button style={{ ...styles.button, marginLeft: "auto" }} onClick={load} disabled={saving}><RefreshCw size={15}/> Refresh</button>
      </div>
    </div>
  );
}
