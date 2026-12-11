
import { useEffect, useMemo, useState } from "react";
import {
  Search, Printer, Eye, MessageCircle, Settings,
  RefreshCw, X, FileText, Receipt
} from "lucide-react";

const SALES_KEY = "alsyed_suite_sales";
const SETTINGS_KEY = "alsyed_suite_invoice_settings";

const defaults = {
  paper: "A4",
  customWidth: "80",
  customHeight: "200",
  orientation: "portrait",
  margin: "8",
  fontSize: "12"
};

const money = value =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK", {
    maximumFractionDigits: 2
  });

const escapeHtml = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

const invoiceNumber = sale => sale?.id || "INVOICE";

function itemAmount(item) {
  if (item.total !== undefined && item.total !== null) {
    return Number(item.total) || 0;
  }
  return Math.max(
    0,
    Number(item.price || 0) * Number(item.quantity || 0) -
    Number(item.discount || 0)
  );
}

function paperSize(settings) {
  if (settings.paper === "Custom") {
    return `${Math.max(20, Number(settings.customWidth) || 80)}mm ${Math.max(20, Number(settings.customHeight) || 200)}mm`;
  }
  if (settings.paper === "58mm") return "58mm auto";
  if (settings.paper === "80mm") return "80mm auto";
  return settings.paper === "A5" ? "A5" : "A4";
}

function invoiceHtml(sale, settings) {
  const thermal = ["58mm", "80mm"].includes(settings.paper);
  const orientation = settings.orientation === "landscape" ? "landscape" : "portrait";
  const margin = Math.max(0, Number(settings.margin) || 0);
  const font = Math.min(24, Math.max(7, Number(settings.fontSize) || 12));

  const rows = (sale.items || []).map(item => `
    <tr>
      <td>
        ${escapeHtml(item.name || item.productName || "Product")}
        <small>${escapeHtml(item.code || "")}</small>
      </td>
      <td class="center">${Number(item.quantity || 0)}</td>
      <td class="right">${money(item.price)}</td>
      <td class="right">${money(itemAmount(item))}</td>
    </tr>
  `).join("");

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${escapeHtml(invoiceNumber(sale))}</title>
<style>
@page {
  size: ${paperSize(settings)} ${thermal ? "" : orientation};
  margin: ${margin}mm;
}
* { box-sizing: border-box; }
body {
  font-family: Arial, sans-serif;
  color: #17243b;
  font-size: ${font}px;
  margin: 0;
}
.invoice { width: 100%; }
.header {
  background: #101d36;
  color: white;
  text-align: center;
  padding: 20px 10px;
  border-bottom: 4px solid #d3a84e;
}
.brand-mark {
  display: inline-block;
  border: 2px solid #d3a84e;
  color: #e4bd70;
  border-radius: 50%;
  width: 44px;
  height: 44px;
  line-height: 40px;
  font-size: 20px;
  font-weight: bold;
  margin-bottom: 7px;
}
h1 { margin: 0; font-size: 1.7em; letter-spacing: 2px; }
.tagline { color: #e3c47e; margin-top: 5px; font-size: .85em; }
.invoice-title {
  text-align: center;
  color: #a77c2d;
  letter-spacing: 3px;
  font-weight: bold;
  margin: 22px 0;
}
.details {
  display: flex;
  justify-content: space-between;
  gap: 15px;
  flex-wrap: wrap;
  padding: 12px;
  background: #f4f6fa;
  border-left: 3px solid #c69b48;
  line-height: 1.9;
}
table { width: 100%; border-collapse: collapse; margin-top: 20px; }
th {
  background: #172844;
  color: white;
  text-align: left;
  padding: 10px 7px;
}
td { border-bottom: 1px solid #e1e5eb; padding: 10px 7px; }
td small { display: block; color: #818a99; margin-top: 3px; }
.center { text-align: center; }
.right { text-align: right; }
.totals {
  width: 100%;
  max-width: 340px;
  margin: 22px 0 0 auto;
  background: #f5f7fa;
  padding: 13px;
  border-radius: 5px;
}
.total-row {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  padding: 7px 0;
}
.total-row span { color: #58657a; }
.total-row strong { text-align: right; white-space: nowrap; }
.grand {
  border-top: 2px solid #c69b48;
  margin-top: 6px;
  padding-top: 12px;
  font-size: 1.2em;
  color: #172844;
}
.footer {
  text-align: center;
  margin-top: 30px;
  padding: 15px 8px;
  border-top: 1px solid #dce1e8;
  color: #69758a;
  line-height: 1.8;
}
.footer strong { color: #a77c2d; }
@media print {
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
</style>
</head>
<body>
<div class="invoice">
  <header class="header">
    <div class="brand-mark">AS</div>
    <h1>AL SYED</h1>
    <div style="letter-spacing:3px">BUSINESS SUITE</div>
    <div class="tagline">One Platform. Complete Business Control.</div>
  </header>

  <div class="invoice-title">SALES INVOICE</div>

  <section class="details">
    <div>
      <div><strong>Invoice No:</strong> ${escapeHtml(invoiceNumber(sale))}</div>
      <div><strong>Customer:</strong> ${escapeHtml(sale.customer || "Walk-in Customer")}</div>
    </div>
    <div>
      <div><strong>Invoice Date:</strong> ${escapeHtml(sale.date || sale.createdAt || "—")}</div>
    </div>
  </section>

  <table>
    <thead>
      <tr>
        <th>Product</th>
        <th class="center">Qty</th>
        <th class="right">Price</th>
        <th class="right">Amount</th>
      </tr>
    </thead>
    <tbody>${rows || "<tr><td colspan='4'>No items</td></tr>"}</tbody>
  </table>

  <section class="totals">
    <div class="total-row"><span>Subtotal</span><strong>${money(sale.subtotal)}</strong></div>
    <div class="total-row"><span>Discount</span><strong>${money(sale.discount)}</strong></div>
    <div class="total-row grand"><span>Grand Total</span><strong>${money(sale.total)}</strong></div>
    <div class="total-row"><span>Amount Received</span><strong>${money(sale.received)}</strong></div>
    <div class="total-row"><span>Remaining Balance</span><strong>${money(sale.remaining)}</strong></div>
    ${Number(sale.change || 0) > 0 ? `<div class="total-row"><span>Change</span><strong>${money(sale.change)}</strong></div>` : ""}
  </section>

  <footer class="footer">
    <strong>Thank You For Your Business!</strong><br/>
    Powered by Al Syed Group<br/>
    Al Syed Business Suite
  </footer>
</div>
</body>
</html>`;
}

export default function Invoices() {
  const [sales, setSales] = useState([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [showSettings, setShowSettings] = useState(false);

  const [settings, setSettings] = useState(() => {
    try {
      return {
        ...defaults,
        ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}")
      };
    } catch {
      return defaults;
    }
  });

  const loadSales = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(SALES_KEY) || "[]");
      setSales(Array.isArray(saved) ? [...saved].reverse() : []);
    } catch {
      setSales([]);
    }
  };

  useEffect(() => {
    loadSales();
    const refresh = () => loadSales();
    window.addEventListener("salesUpdated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("salesUpdated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter(sale =>
      String(sale.id || "").toLowerCase().includes(q) ||
      String(sale.customer || "").toLowerCase().includes(q)
    );
  }, [sales, search]);

  const updateSetting = (key, value) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  };

  const printInvoice = sale => {
    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) {
      alert("Please allow pop-ups for this website.");
      return;
    }
    win.document.open();
    win.document.write(invoiceHtml(sale, settings));
    win.document.close();
    win.focus();
    win.onload = () => win.print();
  };

  const shareWhatsApp = sale => {
    const text = [
      "AL SYED BUSINESS SUITE",
      "SALES INVOICE",
      `Invoice: ${invoiceNumber(sale)}`,
      `Customer: ${sale.customer || "Walk-in Customer"}`,
      `Date: ${sale.date || sale.createdAt || ""}`,
      `Total: ${money(sale.total)}`,
      `Received: ${money(sale.received)}`,
      `Remaining: ${money(sale.remaining)}`,
      "Thank you for your business!"
    ].join("\n");

    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const totalAmount = sales.reduce(
    (sum, sale) => sum + Number(sale.total || 0), 0
  );

  return (
    <div className="page-content">
      <div style={ui.header}>
        <div>
          <h2 style={ui.heading}>Invoice Management</h2>
          <p style={ui.muted}>Professional invoice center • Al Syed Business Suite</p>
        </div>
        <button style={ui.refreshButton} onClick={loadSales}>
          <RefreshCw size={17}/> Refresh
        </button>
      </div>

      <div style={ui.stats}>
        <div className="panel" style={ui.stat}>
          <Receipt size={23}/>
          <span>Total Invoices</span>
          <strong>{sales.length}</strong>
        </div>
        <div className="panel" style={ui.stat}>
          <FileText size={23}/>
          <span>Total Invoice Sales</span>
          <strong>{money(totalAmount)}</strong>
        </div>
      </div>

      <div className="panel" style={ui.panel}>
        <div style={ui.toolbar}>
          <div style={ui.search}>
            <Search size={18}/>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search invoice number or customer..."
              style={ui.searchInput}
            />
          </div>
          <button style={ui.settingsButton} onClick={() => setShowSettings(!showSettings)}>
            <Settings size={17}/> Invoice Settings
          </button>
        </div>

        {showSettings && (
          <section style={ui.settings}>
            <h3 style={ui.sectionTitle}>Print & Paper Settings</h3>
            <div style={ui.grid}>
              <label style={ui.field}>
                Paper Size
                <select style={ui.control} value={settings.paper} onChange={e => updateSetting("paper", e.target.value)}>
                  <option value="A4">A4</option>
                  <option value="A5">A5</option>
                  <option value="58mm">58mm Thermal</option>
                  <option value="80mm">80mm Thermal</option>
                  <option value="Custom">Custom Size</option>
                </select>
              </label>

              {settings.paper === "Custom" && <>
                <label style={ui.field}>
                  Width (mm)
                  <input type="number" min="20" style={ui.control} value={settings.customWidth} onChange={e => updateSetting("customWidth", e.target.value)}/>
                </label>
                <label style={ui.field}>
                  Height (mm)
                  <input type="number" min="20" style={ui.control} value={settings.customHeight} onChange={e => updateSetting("customHeight", e.target.value)}/>
                </label>
              </>}

              <label style={ui.field}>
                Orientation
                <select style={ui.control} value={settings.orientation} onChange={e => updateSetting("orientation", e.target.value)}>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </label>

              <label style={ui.field}>
                Margins (mm)
                <input type="number" min="0" max="30" style={ui.control} value={settings.margin} onChange={e => updateSetting("margin", e.target.value)}/>
              </label>

              <label style={ui.field}>
                Font Size (px)
                <input type="number" min="7" max="24" style={ui.control} value={settings.fontSize} onChange={e => updateSetting("fontSize", e.target.value)}/>
              </label>
            </div>
            <p style={ui.note}>
              Select Save as PDF in your browser print dialog to save a PDF.
              Actual paper handling depends on your printer and its driver settings.
            </p>
          </section>
        )}

        <div style={{ overflowX: "auto" }}>
          <table style={ui.table}>
            <thead>
              <tr>
                <th>Invoice No.</th>
                <th>Customer</th>
                <th>Date</th>
                <th>Total</th>
                <th>Received</th>
                <th>Remaining</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((sale, index) => (
                <tr key={sale.id || index}>
                  <td><strong>{invoiceNumber(sale)}</strong></td>
                  <td>{sale.customer || "Walk-in Customer"}</td>
                  <td>{sale.date || sale.createdAt || "—"}</td>
                  <td>{money(sale.total)}</td>
                  <td>{money(sale.received)}</td>
                  <td>{money(sale.remaining)}</td>
                  <td>
                    <div style={ui.actions}>
                      <button title="Preview" style={ui.viewButton} onClick={() => setSelected(sale)}><Eye size={18}/></button>
                      <button title="Print / PDF" style={ui.printIconButton} onClick={() => printInvoice(sale)}><Printer size={18}/></button>
                      <button title="WhatsApp" style={ui.whatsappIconButton} onClick={() => shareWhatsApp(sale)}><MessageCircle size={18}/></button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan="7" style={ui.empty}>No invoices found. Saved sales will appear here.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div style={ui.overlay} onMouseDown={e => {
          if (e.target === e.currentTarget) setSelected(null);
        }}>
          <div className="panel" style={ui.modal}>
            <div style={ui.modalHeader}>
              <div>
                <h3 style={ui.sectionTitle}>Invoice Preview</h3>
                <span style={ui.muted}>{invoiceNumber(selected)}</span>
              </div>
              <button style={ui.closeButton} onClick={() => setSelected(null)}><X size={20}/></button>
            </div>

            <div style={ui.preview}>
              <div style={ui.previewHeader}>
                <div style={ui.logo}>AS</div>
                <div style={ui.previewBrand}>AL SYED</div>
                <div style={ui.previewSuite}>BUSINESS SUITE</div>
                <div style={ui.tagline}>One Platform. Complete Business Control.</div>
              </div>

              <h3 style={ui.invoiceTitle}>SALES INVOICE</h3>

              <div style={ui.details}>
                <div>
                  <div><strong>Invoice No:</strong> {invoiceNumber(selected)}</div>
                  <div><strong>Customer:</strong> {selected.customer || "Walk-in Customer"}</div>
                </div>
                <div><strong>Date:</strong> {selected.date || selected.createdAt || "—"}</div>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table style={ui.previewTable}>
                  <thead>
                    <tr><th>Product</th><th>Qty</th><th>Price</th><th>Amount</th></tr>
                  </thead>
                  <tbody>
                    {(selected.items || []).map((item, index) => (
                      <tr key={index}>
                        <td>{item.name || item.productName || "Product"}{item.code && <small style={{display:"block",color:"#8992a2"}}>Code: {item.code}</small>}</td>
                        <td>{item.quantity || 0}</td>
                        <td>{money(item.price)}</td>
                        <td>{money(itemAmount(item))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={ui.previewTotals}>
                <div><span>Subtotal</span><strong>{money(selected.subtotal)}</strong></div>
                <div><span>Discount</span><strong>{money(selected.discount)}</strong></div>
                <div style={ui.grand}><span>Grand Total</span><strong>{money(selected.total)}</strong></div>
                <div><span>Amount Received</span><strong>{money(selected.received)}</strong></div>
                <div><span>Remaining Balance</span><strong>{money(selected.remaining)}</strong></div>
              </div>

              <div style={ui.previewFooter}>
                <strong>Thank You For Your Business!</strong>
                <div>Powered by Al Syed Group</div>
                <div>Al Syed Business Suite</div>
              </div>
            </div>

            <div style={ui.modalActions}>
              <button style={ui.whatsappButton} onClick={() => shareWhatsApp(selected)}>
                <MessageCircle size={19}/> WhatsApp
              </button>
              <button style={ui.printButton} onClick={() => printInvoice(selected)}>
                <Printer size={19}/> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ui = {
  header: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    gap: 14, flexWrap: "wrap", marginBottom: 20
  },
  heading: { margin: 0, color: "#172844" },
  muted: { color: "#8490a3", fontSize: 12 },
  stats: {
    display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))",
    gap: 14, marginBottom: 18
  },
  stat: {
    padding: 20, display: "flex", flexDirection: "column",
    gap: 9, color: "#a77c2d"
  },
  panel: { padding: 18 },
  toolbar: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    flexWrap: "wrap", gap: 12, marginBottom: 18
  },
  search: {
    display: "flex", alignItems: "center", gap: 9,
    border: "1px solid #dce2eb", borderRadius: 9,
    padding: "10px 12px", minWidth: 240, maxWidth: 450, flex: 1
  },
  searchInput: { border: 0, outline: 0, width: "100%", background: "transparent", color: "#172844" },
  settings: {
    background: "#f5f7fb", border: "1px solid #e1e6ee",
    borderRadius: 10, padding: 17, marginBottom: 18
  },
  sectionTitle: { margin: 0, fontSize: 17, color: "#172844" },
  grid: {
    display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))",
    gap: 13, marginTop: 15
  },
  field: { display: "flex", flexDirection: "column", gap: 7, fontSize: 13, color: "#58657a", fontWeight: 600 },
  control: { width: "100%", padding: 10, border: "1px solid #d7deea", borderRadius: 7, background: "#fff", color: "#172844" },
  note: { fontSize: 12, color: "#7d8798", lineHeight: 1.6 },
  table: { width: "100%", borderCollapse: "collapse", minWidth: 780, fontSize: 13 },
  actions: { display: "flex", gap: 8, alignItems: "center" },

  refreshButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    gap: 9, minHeight: 42, padding: "0 18px",
    border: "1px solid #d1ad65", borderRadius: 10,
    background: "linear-gradient(135deg,#172844,#0d1930)",
    color: "#f4d58e", fontSize: 13, fontWeight: 700,
    cursor: "pointer", boxShadow: "0 4px 12px rgba(16,29,54,.15)"
  },
  settingsButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    gap: 9, minHeight: 42, padding: "0 18px",
    border: "1px solid #d1ad65", borderRadius: 10,
    background: "linear-gradient(135deg,#172844,#0d1930)",
    color: "#f4d58e", fontSize: 13, fontWeight: 700,
    cursor: "pointer", boxShadow: "0 4px 12px rgba(16,29,54,.15)"
  },
  viewButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    width: 40, height: 40, border: "1px solid #cbd9f0",
    borderRadius: 11, background: "#edf4ff",
    color: "#2456a6", cursor: "pointer"
  },
  printIconButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    width: 40, height: 40, border: "1px solid #d1ad65",
    borderRadius: 11, background: "#172844",
    color: "#f4d58e", cursor: "pointer"
  },
  whatsappIconButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    width: 40, height: 40, border: "1px solid #bce8cd",
    borderRadius: 11, background: "#e9f9ef",
    color: "#159653", cursor: "pointer"
  },
  iconButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    width: 40, height: 40, border: "1px solid #dce2eb",
    borderRadius: 11, background: "#fff", color: "#34435e", cursor: "pointer"
  },
  closeButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    width: 40, height: 40, border: "1px solid #dce2eb",
    borderRadius: 11, background: "#f5f7fa", color: "#34435e", cursor: "pointer"
  },
  empty: { textAlign: "center", padding: 28, color: "#8490a3" },
  overlay: {
    position: "fixed", inset: 0, zIndex: 1000,
    background: "rgba(10,20,39,.72)", display: "flex",
    alignItems: "center", justifyContent: "center", padding: 15
  },
  modal: {
    width: "100%", maxWidth: 780, maxHeight: "92vh",
    overflowY: "auto", padding: 20, background: "#fff"
  },
  modalHeader: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    marginBottom: 16
  },
  preview: {
    border: "1px solid #e0e5ed", borderRadius: 10,
    padding: 22, background: "#fff", color: "#172844"
  },
  previewHeader: {
    textAlign: "center", background: "#101d36", color: "#fff",
    padding: 20, borderBottom: "4px solid #d3a84e"
  },
  logo: {
    width: 42, height: 42, lineHeight: "38px", borderRadius: "50%",
    border: "2px solid #d3a84e", color: "#e4bd70",
    fontWeight: 800, margin: "0 auto 8px"
  },
  previewBrand: { fontSize: 25, fontWeight: 900, letterSpacing: 3 },
  previewSuite: { fontSize: 13, letterSpacing: 4, marginTop: 3 },
  tagline: { color: "#e4bd70", fontSize: 11, marginTop: 7 },
  invoiceTitle: {
    textAlign: "center", color: "#a77c2d",
    letterSpacing: 3, margin: "22px 0"
  },
  details: {
    display: "flex", justifyContent: "space-between",
    gap: 14, flexWrap: "wrap", background: "#f4f6fa",
    borderLeft: "3px solid #c69b48", padding: 13,
    fontSize: 13, lineHeight: 1.9
  },
  previewTable: { width: "100%", borderCollapse: "collapse", marginTop: 20, fontSize: 12 },
  previewTotals: {
    display: "grid", gap: 10, maxWidth: 340,
    margin: "22px 0 0 auto", padding: 14,
    background: "#f5f7fa", borderRadius: 8, fontSize: 13
  },
  grand: {
    display: "flex", justifyContent: "space-between",
    gap: 16, borderTop: "2px solid #c69b48",
    paddingTop: 12, fontSize: 16, color: "#172844"
  },
  previewFooter: {
    textAlign: "center", borderTop: "1px solid #dce1e8",
    marginTop: 28, paddingTop: 15, color: "#69758a",
    fontSize: 12, lineHeight: 1.8
  },
  modalActions: {
    display: "flex", justifyContent: "flex-end",
    flexWrap: "wrap", gap: 12, marginTop: 20
  },
  whatsappButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    gap: 10, minHeight: 46, padding: "0 23px",
    border: "none", borderRadius: 12,
    background: "linear-gradient(135deg,#20c76a,#119b50)",
    color: "#fff", fontSize: 14, fontWeight: 700,
    cursor: "pointer", boxShadow: "0 5px 14px rgba(25,180,95,.25)"
  },
  printButton: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    gap: 10, minHeight: 46, padding: "0 23px",
    border: "1px solid #d1ad65", borderRadius: 12,
    background: "linear-gradient(135deg,#172844,#0d1930)",
    color: "#f4d58e", fontSize: 14, fontWeight: 700,
    cursor: "pointer", boxShadow: "0 5px 14px rgba(16,29,54,.22)"
  }
};
