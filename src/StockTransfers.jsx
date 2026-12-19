import React, { useEffect, useMemo, useState } from "react";
import { getBranchData, saveBranchData } from "./storage.js";

const transfersKey = "stock_transfers";

const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });

export default function StockTransfers({ branches = [], selectedBranchId = "" }) {
  const activeBranches = useMemo(() => branches.filter(branch => branch.is_active), [branches]);
  const [sourceId, setSourceId] = useState(selectedBranchId || "");
  const [destinationId, setDestinationId] = useState("");
  const [sourceProducts, setSourceProducts] = useState([]);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [transfers, setTransfers] = useState(() => getBranchData(transfersKey, selectedBranchId, [], activeBranches.find(branch => branch.id === selectedBranchId)?.is_default === true));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const sourceBranch = activeBranches.find(branch => branch.id === sourceId);
  const destinationBranch = activeBranches.find(branch => branch.id === destinationId);

  useEffect(() => {
    if (selectedBranchId && activeBranches.some(branch => branch.id === selectedBranchId)) {
      setSourceId(selectedBranchId);
    }
  }, [selectedBranchId, activeBranches]);

  useEffect(() => {
    const isDefault = sourceBranch?.is_default === true;
    const items = getBranchData("products", sourceId, [], isDefault);
    setSourceProducts(Array.isArray(items) ? items : []);
    setTransfers(getBranchData(transfersKey, sourceId, [], isDefault));
    setProductId("");
  }, [sourceId, sourceBranch?.is_default]);

  const selectedProduct = sourceProducts.find(product => String(product.id) === productId);

  function completeTransfer(event) {
    event.preventDefault();
    setMessage("");
    setError("");

    if (!sourceBranch || !destinationBranch) return setError("Source aur destination branch select karein.");
    if (sourceId === destinationId) return setError("Source aur destination branch alag honi chahiye.");
    if (!selectedProduct) return setError("Transfer ke liye product select karein.");

    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount <= 0) return setError("Quantity positive whole number honi chahiye.");
    if (Number(selectedProduct.quantity || 0) < amount) return setError("Source branch mein itna stock available nahi.");

    const sourceIsDefault = sourceBranch.is_default === true;
    const destinationIsDefault = destinationBranch.is_default === true;
    const destinationProducts = getBranchData("products", destinationId, [], destinationIsDefault);
    const sourceUpdated = sourceProducts.map(item =>
      item.id === selectedProduct.id
        ? { ...item, quantity: Number(item.quantity || 0) - amount }
        : item
    );

    const productCode = String(selectedProduct.code || selectedProduct.barcode || selectedProduct.sku || "").trim().toLowerCase();
    const matchingDestination = destinationProducts.find(item => {
      const code = String(item.code || item.barcode || item.sku || "").trim().toLowerCase();
      return productCode && code === productCode;
    });

    let destinationUpdated;
    if (matchingDestination) {
      destinationUpdated = destinationProducts.map(item =>
        item.id === matchingDestination.id
          ? { ...item, quantity: Number(item.quantity || 0) + amount }
          : item
      );
    } else {
      destinationUpdated = [
        ...destinationProducts,
        {
          ...selectedProduct,
          id: "transfer-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
          quantity: amount,
          transferredFromBranchId: sourceId
        }
      ];
    }

    const timestamp = new Date().toISOString();
    const record = {
      id: "transfer-" + Date.now(),
      productName: selectedProduct.name,
      productCode: selectedProduct.code || selectedProduct.barcode || selectedProduct.sku || "",
      quantity: amount,
      sourceBranchId: sourceId,
      sourceBranchName: sourceBranch.name,
      destinationBranchId: destinationId,
      destinationBranchName: destinationBranch.name,
      note: note.trim(),
      createdAt: timestamp
    };

    // Keep both branch inventories and the transfer ledger consistent if
    // any localStorage write fails. Browser storage writes are synchronous.
    const sourceBefore = sourceProducts;
    const destinationBefore = Array.isArray(destinationProducts) ? destinationProducts : [];
    const sourceSaved = saveBranchData("products", sourceId, sourceUpdated);
    if (!sourceSaved) {
      setError("Source branch stock save nahi ho saka; transfer cancel kar diya gaya.");
      return;
    }

    const destinationSaved = saveBranchData("products", destinationId, destinationUpdated);
    if (!destinationSaved) {
      saveBranchData("products", sourceId, sourceBefore);
      setError("Destination branch save nahi hui; source stock restore kar diya gaya.");
      return;
    }

    const sourceLedgerBefore = getBranchData(transfersKey, sourceId, [], sourceIsDefault);
    const destinationLedgerBefore = getBranchData(transfersKey, destinationId, [], destinationIsDefault);
    const sourceLedgerAfter = [ { ...record, ledgerBranchId: sourceId, ledgerSide: "out" }, ...(Array.isArray(sourceLedgerBefore) ? sourceLedgerBefore : []) ].slice(0, 500);
    const destinationLedgerAfter = [ { ...record, ledgerBranchId: destinationId, ledgerSide: "in" }, ...(Array.isArray(destinationLedgerBefore) ? destinationLedgerBefore : []) ].slice(0, 500);
    const sourceLedgerSaved = saveBranchData(transfersKey, sourceId, sourceLedgerAfter);
    const destinationLedgerSaved = sourceLedgerSaved && saveBranchData(transfersKey, destinationId, destinationLedgerAfter);
    if (!sourceLedgerSaved || !destinationLedgerSaved) {
      saveBranchData("products", sourceId, sourceBefore);
      saveBranchData("products", destinationId, destinationBefore);
      saveBranchData(transfersKey, sourceId, sourceLedgerBefore);
      saveBranchData(transfersKey, destinationId, destinationLedgerBefore);
      setError("Transfer history save nahi hui; stock aur dono branch ledgers restore karne ki koshish ki gayi.");
      return;
    }
    setTransfers(sourceLedgerAfter);
    setSourceProducts(sourceUpdated);
    setQuantity("1");
    setNote("");
    setMessage("Stock transfer local branch records mein save ho gaya.");
  }

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", display: "grid", gap: 18 }}>
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 }}>
        <h2 style={{ marginTop: 0 }}>Stock Transfer</h2>
        <p style={{ color: "#64748b", marginTop: -8 }}>Ek branch se doosri branch mein stock move karein.</p>
        {activeBranches.length < 2 ? (
          <p>Stock transfer ke liye kam az kam 2 active branches zaroori hain.</p>
        ) : (
          <form onSubmit={completeTransfer} style={{ display: "grid", gap: 12 }}>
            <label>Source Branch
              <select value={sourceId} onChange={event => setSourceId(event.target.value)} style={fieldStyle}>
                <option value="">Select source</option>
                {activeBranches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </label>
            <label>Destination Branch
              <select value={destinationId} onChange={event => setDestinationId(event.target.value)} style={fieldStyle}>
                <option value="">Select destination</option>
                {activeBranches.filter(branch => branch.id !== sourceId).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </label>
            <label>Product
              <select value={productId} onChange={event => setProductId(event.target.value)} style={fieldStyle}>
                <option value="">Select product</option>
                {sourceProducts.map(product => <option key={product.id} value={String(product.id)}>{product.name} — Stock: {Number(product.quantity || 0)}</option>)}
              </select>
            </label>
            {selectedProduct && <p style={{ margin: 0, color: "#475569" }}>Current source stock: {selectedProduct.quantity} · Sale price: {money(selectedProduct.sale)}</p>}
            <label>Quantity
              <input type="number" min="1" step="1" value={quantity} onChange={event => setQuantity(event.target.value)} style={fieldStyle} />
            </label>
            <label>Note (optional)
              <input value={note} onChange={event => setNote(event.target.value)} placeholder="Transfer reason / reference" style={fieldStyle} />
            </label>
            <button type="submit" style={buttonStyle}>Confirm Stock Transfer</button>
          </form>
        )}
        {message && <p style={{ color: "#047857", fontWeight: 600 }}>{message}</p>}
        {error && <p style={{ color: "#b91c1c", fontWeight: 600 }}>{error}</p>}
      </section>

      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 }}>
        <h3 style={{ marginTop: 0 }}>Recent Transfers</h3>
        {transfers.length === 0 ? <p style={{ color: "#64748b" }}>Abhi koi stock transfer record nahi.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
              <thead><tr>{["Date", "Product", "Qty", "From", "To", "Note"].map(label => <th key={label} style={cellStyle}>{label}</th>)}</tr></thead>
              <tbody>{transfers.slice(0, 30).map(item => <tr key={item.id}>
                <td style={cellStyle}>{new Date(item.createdAt).toLocaleString()}</td>
                <td style={cellStyle}>{item.productName}</td>
                <td style={cellStyle}>{item.quantity}</td>
                <td style={cellStyle}>{item.sourceBranchName}</td>
                <td style={cellStyle}>{item.destinationBranchName}</td>
                <td style={cellStyle}>{item.note || "—"}</td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
      <p style={{ color: "#92400e", fontSize: 12 }}>Important: Transfer history ab har branch ke local record mein alag save hoti hai. Stock aur ledger writes abhi browser-local hain; cloud database transaction, cross-device sync aur transfer approval workflow abhi implement nahi hua.</p>
    </div>
  );
}

const fieldStyle = { width: "100%", boxSizing: "border-box", display: "block", marginTop: 6, padding: 11, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" };
const buttonStyle = { border: 0, borderRadius: 9, padding: "12px 16px", background: "#5b21b6", color: "#fff", fontWeight: 700, cursor: "pointer" };
const cellStyle = { textAlign: "left", padding: 10, borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" };
