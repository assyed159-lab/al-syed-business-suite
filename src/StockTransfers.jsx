import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildCsv } from "./csvExportUtils.js";
import {
  getCloudBranchProducts,
  getCloudStockTransfers,
  commitCloudStockTransfer,
  createCloudIdempotencyKey
} from "./supabase.js";

export default function StockTransfers({ branches = [], selectedBranchId = "" }) {
  const activeBranches = useMemo(
    () => branches.filter(branch => branch.is_active),
    [branches]
  );
  const [sourceId, setSourceId] = useState(selectedBranchId || "");
  const [destinationId, setDestinationId] = useState("");
  const [sourceProducts, setSourceProducts] = useState([]);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [transfers, setTransfers] = useState([]);
  const [transferSearch, setTransferSearch] = useState("");
  const [transferDirection, setTransferDirection] = useState("all");
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [cloudError, setCloudError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const pendingRequest = useRef(null);

  const sourceBranch = activeBranches.find(branch => branch.id === sourceId);
  const destinationBranch = activeBranches.find(branch => branch.id === destinationId);
  const selectedProduct = sourceProducts.find(product => String(product.id) === productId);

  const branchName = id => branches.find(branch => branch.id === id)?.name || "Branch";
  const visibleTransfers = useMemo(() => {
    const term = transferSearch.trim().toLowerCase();
    return transfers.filter(item => {
      const sourceName = branchName(item.sourceBranchId);
      const destinationName = branchName(item.destinationBranchId);
      const matchesSearch = !term || [
        item.id, item.productName, item.productCode, item.createdAt,
        sourceName, destinationName, item.quantity
      ].some(value => String(value ?? "").toLowerCase().includes(term));
      const matchesDirection = transferDirection === "all" ||
        (transferDirection === "outgoing" && item.sourceBranchId === sourceId) ||
        (transferDirection === "incoming" && item.destinationBranchId === sourceId);
      return matchesSearch && matchesDirection;
    }).slice().sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [transfers, transferSearch, transferDirection, sourceId, branches]);

  useEffect(() => {
    if (selectedBranchId && activeBranches.some(branch => branch.id === selectedBranchId)) {
      setSourceId(selectedBranchId);
    }
  }, [selectedBranchId, activeBranches]);

  useEffect(() => {
    let active = true;

    async function loadCloudData() {
      if (!sourceId) {
        setSourceProducts([]);
        setTransfers([]);
        setCloudStatus("error");
        setCloudError("Pehle source branch select karein.");
        return;
      }

      setCloudStatus("loading");
      setCloudError("");
      try {
        const [products, history] = await Promise.all([
          getCloudBranchProducts(sourceId),
          getCloudStockTransfers()
        ]);
        if (!active) return;
        setSourceProducts(Array.isArray(products) ? products : []);
        setTransfers(Array.isArray(history) ? history : []);
        setCloudStatus("ready");
      } catch (loadError) {
        if (!active) return;
        setSourceProducts([]);
        setTransfers([]);
        setCloudStatus("error");
        setCloudError(loadError?.message || "Cloud stock transfer data load nahi ho saka.");
      }
    }

    loadCloudData();
    return () => { active = false; };
  }, [sourceId, refreshKey]);

  async function completeTransfer(event) {
    event.preventDefault();
    setMessage("");
    setError("");

    if (cloudStatus !== "ready" || saving) {
      setError("Cloud stock transfer system abhi ready nahi.");
      return;
    }
    if (!sourceBranch || !destinationBranch) {
      setError("Source aur destination branch select karein.");
      return;
    }
    if (sourceId === destinationId) {
      setError("Source aur destination branch alag honi chahiye.");
      return;
    }
    if (!selectedProduct) {
      setError("Transfer ke liye product select karein.");
      return;
    }

    const amount = Number(quantity);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 999999 || Number(amount.toFixed(3)) !== amount) {
      setError("Quantity positive honi chahiye aur maximum 3 decimal places allowed hain.");
      return;
    }
    if (!String(selectedProduct.code || "").trim()) {
      setError("Is product ka item code missing hai. Transfer se pehle Inventory mein item code add karein.");
      return;
    }
    if (Number(selectedProduct.quantity || 0) < amount) {
      setError("Source branch mein itna stock available nahi.");
      return;
    }

    const cleanNote = note.trim();
    const signature = [sourceId, destinationId, productId, amount, cleanNote].join("|");
    try {
      if (!pendingRequest.current || pendingRequest.current.signature !== signature) {
        pendingRequest.current = {
          signature,
          key: createCloudIdempotencyKey()
        };
      }
    } catch (keyError) {
      setError(keyError?.message || "Secure transfer key generate nahi ho saki.");
      return;
    }

    setSaving(true);
    try {
      const result = await commitCloudStockTransfer({
        sourceBranchId: sourceId,
        destinationBranchId: destinationId,
        productId: selectedProduct.id,
        quantity: amount,
        note: cleanNote,
        idempotencyKey: pendingRequest.current.key
      });

      pendingRequest.current = null;
      setQuantity("1");
      setNote("");
      setMessage(
        `Stock transfer cloud mein complete ho gaya. ${amount} units ${sourceBranch.name} se ${destinationBranch.name} bhej diye gaye.`
      );
      setRefreshKey(value => value + 1);
      if (result.replayed) {
        setMessage("Pehle wali stock transfer request safely confirm ho gayi; duplicate transfer nahi bana.");
      }
    } catch (transferError) {
      setError(
        (transferError?.message || "Stock transfer confirm nahi ho saka.") +
        " Agar dobara try karna ho to wahi details rakhein; duplicate transfer se bachne ke liye request key preserve hai."
      );
    } finally {
      setSaving(false);
    }
  }

  function exportVisibleTransfers() {
    if (cloudStatus !== "ready" || !visibleTransfers.length) return;
    const rows = [
      ["Transfer Date", "Transfer ID", "Product", "Product Code", "Quantity", "Source Branch", "Destination Branch"],
      ...visibleTransfers.map(item => [
        item.createdAt || "",
        item.id || "",
        item.productName || "",
        item.productCode || "",
        Number(item.quantity || 0),
        branchName(item.sourceBranchId),
        branchName(item.destinationBranchId)
      ])
    ];
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const dateLabel = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-stock-transfers-" + (sourceId || "branch") + "-" + dateLabel + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const statusText = cloudStatus === "ready"
    ? "Cloud connected • Stock transfers and history are saved in Supabase."
    : cloudStatus === "loading"
      ? "Cloud stock data loading..."
      : `Cloud stock transfer unavailable • ${cloudError}`;

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", display: "grid", gap: 18 }}>
      <section style={panelStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: 0 }}>Cloud Stock Transfer</h2>
            <p style={{ color: "#64748b", margin: "6px 0 0" }}>Ek branch se doosri branch mein stock securely move karein.</p>
          </div>
          <button type="button" onClick={() => setRefreshKey(value => value + 1)} disabled={cloudStatus === "loading" || saving} style={secondaryButton}>
            Refresh Cloud Data
          </button>
        </div>

        <div role="status" style={{
          marginTop: 16,
          padding: 12,
          borderRadius: 9,
          background: cloudStatus === "ready" ? "#ecfdf5" : "#fff7ed",
          color: cloudStatus === "ready" ? "#065f46" : "#9a3412",
          fontSize: 13
        }}>
          {statusText}
        </div>

        {activeBranches.length < 2 ? (
          <p style={{ color: "#92400e", marginTop: 18 }}>Cloud stock transfer ke liye kam az kam 2 active branches zaroori hain.</p>
        ) : (
          <form onSubmit={completeTransfer} style={{ display: "grid", gap: 14, marginTop: 18 }}>
            <div style={gridStyle}>
              <label style={labelStyle}>Source Branch
                <select value={sourceId} onChange={event => { setSourceId(event.target.value); setProductId(""); }} disabled={saving} style={fieldStyle}>
                  <option value="">Select source</option>
                  {activeBranches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
              <label style={labelStyle}>Destination Branch
                <select value={destinationId} onChange={event => setDestinationId(event.target.value)} disabled={saving} style={fieldStyle}>
                  <option value="">Select destination</option>
                  {activeBranches.filter(branch => branch.id !== sourceId).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
            </div>

            <label style={labelStyle}>Product
              <select value={productId} onChange={event => setProductId(event.target.value)} disabled={cloudStatus !== "ready" || saving} style={fieldStyle}>
                <option value="">Select cloud product</option>
                {sourceProducts.map(product => (
                  <option key={product.id} value={String(product.id)}>
                    {product.name} · {product.code || product.barcode || product.sku || "No code"} · Stock: {Number(product.quantity || 0)}
                  </option>
                ))}
              </select>
            </label>

            {selectedProduct && (
              <div style={{ padding: 12, background: "#f8fafc", borderRadius: 9, color: "#475569", fontSize: 13 }}>
                <strong>{selectedProduct.name}</strong>
                <span> · Item code: {selectedProduct.code || "—"} · Available source stock: {selectedProduct.quantity}</span>
              </div>
            )}

            <div style={gridStyle}>
              <label style={labelStyle}>Transfer Quantity
                <input type="number" min="0.001" max="999999" step="0.001" value={quantity} onChange={event => setQuantity(event.target.value)} disabled={saving} style={fieldStyle} />
              </label>
              <label style={labelStyle}>Note (optional)
                <input value={note} onChange={event => setNote(event.target.value)} maxLength={500} placeholder="Transfer reason / reference" disabled={saving} style={fieldStyle} />
              </label>
            </div>

            <button type="submit" disabled={cloudStatus !== "ready" || saving || activeBranches.length < 2} style={{ ...primaryButton, opacity: cloudStatus === "ready" && !saving ? 1 : 0.55 }}>
              {saving ? "Processing Secure Transfer..." : "Confirm Cloud Stock Transfer"}
            </button>
          </form>
        )}

        {message && <p role="status" style={{ color: "#047857", fontWeight: 600, lineHeight: 1.5 }}>{message}</p>}
        {error && <p role="alert" style={{ color: "#b91c1c", fontWeight: 600, lineHeight: 1.5 }}>{error}</p>}
      </section>

      <section style={panelStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>Cloud Transfer History</h3>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ color: "#64748b", fontSize: 12 }}>{visibleTransfers.length} shown / {transfers.length} records</span>
            <button type="button" onClick={exportVisibleTransfers} disabled={cloudStatus !== "ready" || !visibleTransfers.length} style={{ ...secondaryButton, opacity: cloudStatus === "ready" && visibleTransfers.length ? 1 : 0.55 }}>Export Visible CSV</button>
          </div>
        </div>
        {cloudStatus === "ready" && transfers.length > 0 && <div style={{ display: "grid", gridTemplateColumns: "minmax(220px,1fr) minmax(150px,220px)", gap: 10, marginTop: 12 }}>
          <input aria-label="Search stock transfer history" value={transferSearch} onChange={event => setTransferSearch(event.target.value)} placeholder="Search product, code, branch, date or ID..." style={fieldStyle} />
          <select aria-label="Filter stock transfers by direction" value={transferDirection} onChange={event => setTransferDirection(event.target.value)} style={fieldStyle}>
            <option value="all">All transfers</option><option value="outgoing">Outgoing from selected branch</option><option value="incoming">Incoming to selected branch</option>
          </select>
        </div>}

        {cloudStatus === "loading" ? (
          <p style={{ color: "#64748b" }}>Transfer history loading...</p>
        ) : cloudStatus !== "ready" ? (
          <p style={{ color: "#92400e" }}>Cloud history available nahi. Connection restore karke refresh karein.</p>
        ) : transfers.length === 0 ? (
          <p style={{ color: "#64748b" }}>Abhi koi cloud stock transfer record nahi.</p>
        ) : visibleTransfers.length === 0 ? (
          <p style={{ color: "#64748b" }}>Search/filter ke mutabiq koi transfer nahi mila.</p>
        ) : (
          <div style={{ overflowX: "auto", marginTop: 12 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720 }}>
              <thead>
                <tr>{["Date", "Product", "Code", "Qty", "From", "To", "Note"].map(label => <th key={label} style={cellStyle}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {visibleTransfers.map(item => (
                  <tr key={item.id}>
                    <td style={cellStyle}>{new Date(item.createdAt).toLocaleString()}</td>
                    <td style={cellStyle}>{item.productName}</td>
                    <td style={cellStyle}>{item.productCode}</td>
                    <td style={cellStyle}>{item.quantity}</td>
                    <td style={cellStyle}>{branchName(item.sourceBranchId)}</td>
                    <td style={cellStyle}>{branchName(item.destinationBranchId)}</td>
                    <td style={cellStyle}>{item.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p style={{ color: "#64748b", fontSize: 12, lineHeight: 1.6 }}>
        Transfer server par ek atomic transaction mein hota hai: source stock kam, destination stock zyada, dono stock-movement records aur transfer history ek saath save hote hain. Agar destination par item code nahi ho to product ki branch-specific copy banayi jati hai. Duplicate retry se stock dobara move nahi hota.
      </p>
    </div>
  );
}

const panelStyle = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 14,
  padding: 20
};
const gridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
  gap: 14
};
const labelStyle = {
  display: "block",
  color: "#334155",
  fontSize: 13,
  fontWeight: 600
};
const fieldStyle = {
  width: "100%",
  boxSizing: "border-box",
  display: "block",
  marginTop: 6,
  padding: 11,
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  background: "#fff"
};
const primaryButton = {
  border: 0,
  borderRadius: 9,
  padding: "12px 16px",
  background: "#5b21b6",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer"
};
const secondaryButton = {
  border: "1px solid #cbd5e1",
  borderRadius: 9,
  padding: "9px 12px",
  background: "#fff",
  color: "#334155",
  fontWeight: 600,
  cursor: "pointer"
};
const cellStyle = {
  textAlign: "left",
  padding: 10,
  borderBottom: "1px solid #e2e8f0",
  whiteSpace: "nowrap",
  fontSize: 13
};
