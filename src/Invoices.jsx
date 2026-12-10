
import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Printer,
  Eye,
  MessageCircle,
  Settings,
  RefreshCw,
  X,
  FileText,
} from "lucide-react";

const SALES_KEY = "alsyed_suite_sales";
const SETTINGS_KEY = "alsyed_suite_invoice_settings";

const defaultSettings = {
  paper: "A4",
  customWidth: "80",
  customHeight: "200",
  orientation: "portrait",
  margin: "8",
  fontSize: "12",
};

function money(value) {
  return `Rs. ${Number(value || 0).toLocaleString("en-PK", {
    maximumFractionDigits: 2,
  })}`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function getInvoiceNumber(sale) {
  return sale?.id || "INVOICE";
}

function getItemAmount(item) {
  if (item.total !== undefined && item.total !== null) {
    return Number(item.total) || 0;
  }

  const gross = Number(item.price || 0) * Number(item.quantity || 0);
  return Math.max(0, gross - Number(item.discount || 0));
}

function getPaperSize(settings) {
  if (settings.paper === "Custom") {
    const width = Math.max(20, Number(settings.customWidth) || 80);
    const height = Math.max(20, Number(settings.customHeight) || 200);
    return `${width}mm ${height}mm`;
  }

  if (settings.paper === "58mm") return "58mm auto";
  if (settings.paper === "80mm") return "80mm auto";

  return settings.paper === "A5" ? "A5" : "A4";
}

function buildInvoiceHtml(sale, settings) {
  const paperSize = getPaperSize(settings);
  const margin = Math.max(0, Number(settings.margin) || 0);
  const fontSize = Math.min(24, Math.max(7, Number(settings.fontSize) || 12));
  const landscape = settings.orientation === "landscape";
  const isThermal = settings.paper === "58mm" || settings.paper === "80mm";

  const items = Array.isArray(sale.items) ? sale.items : [];

  const rows = items.map((item) => `
    <tr>
      <td>
        ${escapeHtml(item.name || item.productName || "Product")}
        <small>${escapeHtml(item.code || "")}</small>
      </td>
      <td class="center">${Number(item.quantity || 0)}</td>
      <td class="right">${money(item.price)}</td>
      <td class="right">${money(getItemAmount(item))}</td>
    </tr>
  `).join("");

  const invoiceDate = sale.date || sale.createdAt || new Date().toLocaleString();

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${escapeHtml(getInvoiceNumber(sale))}</title>
<style>
  @page {
    size: ${paperSize} ${isThermal ? "" : landscape ? "landscape" : "portrait"};
    margin: ${margin}mm;
  }
  * { box-sizing: border-box; }
  body {
    font-family: Arial, sans-serif;
    color: #182033;
    font-size: ${fontSize}px;
    margin: 0;
    padding: 0;
  }
  .invoice { width: 100%; max-width: 100%; }
  .header {
    text-align: center;
    border-bottom: 2px solid #c59a42;
    padding-bottom: 12px;
    margin-bottom: 14px;
  }
  h1 { font-size: 1.8em; margin: 0 0 5px; }
  .brand { font-size: .9em; color: #687080; }
  .invoice-title {
    text-align: center;
    margin: 12px 0;
    font-weight: bold;
    letter-spacing: 2px;
  }
  .details { margin: 12px 0; line-height: 1.8; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th, td { border-bottom: 1px solid #ddd; padding: 7px 4px; }
  th { background: #f2f3f6; text-align: left; }
  td small { display: block; color: #777; font-size: .8em; }
  .right { text-align: right; }
  .center { text-align: center; }
  .totals { width: 100%; max-width: 330px; margin: 14px 0 0 auto; }
  .total-row {
    display: flex; justify-content: space-between;
    padding: 5px 0; gap: 12px;
  }
  .grand {
    border-top: 2px solid #c59a42;
    font-size: 1.2em; font-weight: bold; padding-top: 9px;
  }
  .footer {
    text-align: center; margin-top: 28px;
    border-top: 1px solid #ddd; padding-top: 12px;
    color: #687080;
  }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
  <main class="invoice">
    <header class="header">
      <h1>AL SYED BUSINESS SUITE</h1>
      <div class="brand">AL SYED GROUP</div>
    </header>

    <div class="invoice-title">SALES INVOICE</div>

    <section class="details">
      <div><strong>Invoice No:</strong> ${escapeHtml(getInvoiceNumber(sale))}</div>
      <div><strong>Date:</strong> ${escapeHtml(invoiceDate)}</div>
      <div><strong>Customer:</strong> ${escapeHtml(sale.customer || "Walk-in Customer")}</div>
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
      <div class="total-row grand"><span>Total</span><strong>${money(sale.total)}</strong></div>
      <div class="total-row"><span>Received</span><strong>${money(sale.received)}</strong></div>
      <div class="total-row"><span>Remaining</span><strong>${money(sale.remaining)}</strong></div>
      ${Number(sale.change || 0) > 0
        ? `<div class="total-row"><span>Change</span><strong>${money(sale.change)}</strong></div>`
        : ""}
    </section>

    <footer class="footer">
      <strong>Thank you for shopping with us!</strong><br/>
      Powered by Al Syed Business Suite
    </footer>
  </main>
</body>
</html>`;
}

export default function Invoices() {
  const [sales, setSales] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedSale, setSelectedSale] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState(() => {
    try {
      return {
        ...defaultSettings,
        ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"),
      };
    } catch {
      return defaultSettings;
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

  const filteredSales = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return sales;

    return sales.filter((sale) =>
      String(sale.id || "").toLowerCase().includes(query) ||
      String(sale.customer || "").toLowerCase().includes(query)
    );
  }, [sales, search]);

  const updateSetting = (key, value) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  };

  const printInvoice = (sale) => {
    const printWindow = window.open("", "_blank", "width=900,height=700");

    if (!printWindow) {
      alert("Print window blocked. Please allow pop-ups for this website.");
      return;
    }

    printWindow.document.open();
    printWindow.document.write(buildInvoiceHtml(sale, settings));
    printWindow.document.close();
    printWindow.focus();

    printWindow.onload = () => {
      printWindow.print();
    };
  };

  const shareWhatsApp = (sale) => {
    const lines = [
      "AL SYED BUSINESS SUITE",
      "Sales Invoice",
      `Invoice: ${getInvoiceNumber(sale)}`,
      `Customer: ${sale.customer || "Walk-in Customer"}`,
      `Date: ${sale.date || sale.createdAt || ""}`,
      `Total: ${money(sale.total)}`,
      `Received: ${money(sale.received)}`,
      `Remaining: ${money(sale.remaining)}`,
      "Thank you for shopping with us!",
    ];

    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const totalInvoices = sales.length;
  const totalAmount = sales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);

  return (
    <div className="page-content">
      <div className="page-header" style={styles.header}>
        <div>
          <h2 style={styles.heading}>Invoice Management</h2>
          <p style={styles.subheading}>Search, preview, print and share sales invoices.</p>
        </div>

        <button className="btn btn-secondary" onClick={loadSales}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      <div style={styles.stats}>
        <div className="panel" style={styles.statCard}>
          <FileText size={21} />
          <span>Total Invoices</span>
          <strong>{totalInvoices}</strong>
        </div>
        <div className="panel" style={styles.statCard}>
          <span>Total Invoice Sales</span>
          <strong>{money(totalAmount)}</strong>
        </div>
      </div>

      <div className="panel" style={styles.panel}>
        <div style={styles.toolbar}>
          <div style={styles.searchBox}>
            <Search size={18} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search invoice number or customer..."
              style={styles.searchInput}
            />
          </div>

          <button
            className="btn btn-secondary"
            onClick={() => setShowSettings(!showSettings)}
          >
            <Settings size={16} /> Invoice Settings
          </button>
        </div>

        {showSettings && (
          <div style={styles.settingsBox}>
            <h3 style={styles.sectionTitle}>Print & Paper Settings</h3>

            <div style={styles.settingsGrid}>
              <label style={styles.field}>
                Paper Size
                <select
                  value={settings.paper}
                  onChange={(e) => updateSetting("paper", e.target.value)}
                  style={styles.control}
                >
                  <option value="A4">A4</option>
                  <option value="A5">A5</option>
                  <option value="58mm">58mm Thermal</option>
                  <option value="80mm">80mm Thermal</option>
                  <option value="Custom">Custom Size</option>
                </select>
              </label>

              {settings.paper === "Custom" && (
                <>
                  <label style={styles.field}>
                    Width (mm)
                    <input
                      type="number"
                      min="20"
                      value={settings.customWidth}
                      onChange={(e) => updateSetting("customWidth", e.target.value)}
                      style={styles.control}
                    />
                  </label>
                  <label style={styles.field}>
                    Height (mm)
                    <input
                      type="number"
                      min="20"
                      value={settings.customHeight}
                      onChange={(e) => updateSetting("customHeight", e.target.value)}
                      style={styles.control}
                    />
                  </label>
                </>
              )}

              <label style={styles.field}>
                Orientation
                <select
                  value={settings.orientation}
                  onChange={(e) => updateSetting("orientation", e.target.value)}
                  style={styles.control}
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </label>

              <label style={styles.field}>
                Margins (mm)
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={settings.margin}
                  onChange={(e) => updateSetting("margin", e.target.value)}
                  style={styles.control}
                />
              </label>

              <label style={styles.field}>
                Font Size (px)
                <input
                  type="number"
                  min="7"
                  max="24"
                  value={settings.fontSize}
                  onChange={(e) => updateSetting("fontSize", e.target.value)}
                  style={styles.control}
                />
              </label>
            </div>

            <p style={styles.note}>
              Printer options and final paper handling also depend on your printer driver and browser print dialog.
              You can choose “Save as PDF” in that dialog.
            </p>
          </div>
        )}

        <div style={styles.tableWrap}>
          <table style={styles.table}>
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
              {filteredSales.map((sale, index) => (
                <tr key={sale.id || index}>
                  <td>{getInvoiceNumber(sale)}</td>
                  <td>{sale.customer || "Walk-in Customer"}</td>
                  <td>{sale.date || sale.createdAt || "—"}</td>
                  <td>{money(sale.total)}</td>
                  <td>{money(sale.received)}</td>
                  <td>{money(sale.remaining)}</td>
                  <td>
                    <div style={styles.actions}>
                      <button
                        title="Preview invoice"
                        style={styles.iconButton}
                        onClick={() => setSelectedSale(sale)}
                      >
                        <Eye size={17} />
                      </button>
                      <button
                        title="Print or save PDF"
                        style={styles.iconButton}
                        onClick={() => printInvoice(sale)}
                      >
                        <Printer size={17} />
                      </button>
                      <button
                        title="Share on WhatsApp"
                        style={styles.iconButton}
                        onClick={() => shareWhatsApp(sale)}
                      >
                        <MessageCircle size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredSales.length === 0 && (
                <tr>
                  <td colSpan="7" style={styles.empty}>
                    No invoices found. Saved sales will appear here automatically.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedSale && (
        <div style={styles.overlay} onMouseDown={(e) => {
          if (e.target === e.currentTarget) setSelectedSale(null);
        }}>
          <div className="panel" style={styles.modal}>
            <div style={styles.modalHeader}>
              <div>
                <h3 style={styles.sectionTitle}>Invoice Preview</h3>
                <span style={styles.note}>{getInvoiceNumber(selectedSale)}</span>
              </div>
              <button
                style={styles.iconButton}
                onClick={() => setSelectedSale(null)}
                aria-label="Close preview"
              >
                <X size={20} />
              </button>
            </div>

            <div style={styles.preview}>
              <div style={styles.previewBrand}>AL SYED BUSINESS SUITE</div>
              <div style={styles.previewGroup}>AL SYED GROUP</div>
              <h3 style={styles.previewTitle}>SALES INVOICE</h3>

              <div style={styles.previewDetails}>
                <div><strong>Invoice:</strong> {getInvoiceNumber(selectedSale)}</div>
                <div><strong>Date:</strong> {selectedSale.date || selectedSale.createdAt || "—"}</div>
                <div><strong>Customer:</strong> {selectedSale.customer || "Walk-in Customer"}</div>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table style={styles.previewTable}>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedSale.items || []).map((item, index) => (
                      <tr key={index}>
                        <td>{item.name || item.productName || "Product"}</td>
                        <td>{item.quantity || 0}</td>
                        <td>{money(item.price)}</td>
                        <td>{money(getItemAmount(item))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={styles.previewTotals}>
                <div><span>Subtotal</span><strong>{money(selectedSale.subtotal)}</strong></div>
                <div><span>Discount</span><strong>{money(selectedSale.discount)}</strong></div>
                <div style={styles.previewGrand}><span>Total</span><strong>{money(selectedSale.total)}</strong></div>
                <div><span>Received</span><strong>{money(selectedSale.received)}</strong></div>
                <div><span>Remaining</span><strong>{money(selectedSale.remaining)}</strong></div>
              </div>

              <p style={styles.thanks}>Thank you for shopping with us!</p>
            </div>

            <div style={styles.modalActions}>
              <button className="btn btn-secondary" onClick={() => shareWhatsApp(selectedSale)}>
                <MessageCircle size={16} /> WhatsApp
              </button>
              <button className="btn btn-primary" onClick={() => printInvoice(selectedSale)}>
                <Printer size={16} /> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    flexWrap: "wrap",
    marginBottom: 20,
  },
  heading: { margin: 0 },
  subheading: { margin: "6px 0 0", color: "#778096", fontSize: 13 },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 14,
    marginBottom: 18,
  },
  statCard: {
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 8,
    color: "#647087",
  },
  panel: { padding: 18 },
  toolbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 18,
  },
  searchBox: {
    display: "flex",
    alignItems: "center",
    gap: 9,
    border: "1px solid #dce1ea",
    borderRadius: 9,
    padding: "9px 12px",
    minWidth: 240,
    flex: 1,
    maxWidth: 440,
  },
  searchInput: {
    border: 0,
    outline: 0,
    width: "100%",
    background: "transparent",
    color: "inherit",
  },
  settingsBox: {
    background: "#f7f8fb",
    border: "1px solid #e2e6ee",
    borderRadius: 10,
    padding: 16,
    marginBottom: 18,
  },
  sectionTitle: { margin: 0, fontSize: 17 },
  settingsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
    gap: 13,
    marginTop: 15,
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: 7,
    fontSize: 13,
    fontWeight: 600,
    color: "#59647a",
  },
  control: {
    width: "100%",
    padding: "10px",
    border: "1px solid #d7dce6",
    borderRadius: 7,
    background: "#fff",
    color: "#182033",
  },
  note: { color: "#7b8495", fontSize: 12, lineHeight: 1.6 },
  tableWrap: { width: "100%", overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", minWidth: 780, fontSize: 13 },
  actions: { display: "flex", gap: 7 },
  iconButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    border: "1px solid #dce1ea",
    borderRadius: 7,
    background: "#fff",
    color: "#34405a",
    cursor: "pointer",
  },
  empty: { textAlign: "center", padding: 28, color: "#858da0" },
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    background: "rgba(15, 23, 42, .65)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 15,
  },
  modal: {
    width: "100%",
    maxWidth: 760,
    maxHeight: "92vh",
    overflowY: "auto",
    padding: 20,
    background: "#fff",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  preview: {
    border: "1px solid #e0e3e9",
    padding: 22,
    color: "#182033",
    background: "#fff",
  },
  previewBrand: {
    textAlign: "center",
    fontWeight: 800,
    fontSize: 22,
    letterSpacing: 1,
  },
  previewGroup: {
    textAlign: "center",
    color: "#7b8495",
    fontSize: 12,
    marginTop: 4,
  },
  previewTitle: {
    textAlign: "center",
    letterSpacing: 2,
    borderBottom: "2px solid #c59a42",
    paddingBottom: 12,
  },
  previewDetails: { lineHeight: 1.9, fontSize: 13, marginBottom: 15 },
  previewTable: { width: "100%", borderCollapse: "collapse", fontSize: 12 },
  previewTotals: {
    display: "grid",
    gap: 8,
    maxWidth: 300,
    margin: "18px 0 0 auto",
    fontSize: 13,
  },
  previewGrand: {
    borderTop: "2px solid #c59a42",
    paddingTop: 8,
    fontSize: 16,
    fontWeight: 800,
  },
  thanks: {
    textAlign: "center",
    borderTop: "1px solid #ddd",
    paddingTop: 14,
    marginTop: 25,
    color: "#687080",
    fontSize: 13,
  },
  modalActions: {
    display: "flex",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 16,
  },
};
