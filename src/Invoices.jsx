
import { useEffect, useMemo, useState } from "react";
import {
  getCloudBranchSales,
  getCloudBranchSalesReturns,
  getCloudBranchSalesExchanges,
  getCloudBranchStoreCredits,
  getCloudBusinessSettings,
  getCloudBusinessBranding,
  getCloudSessionContext
} from "./supabase.js";
import { normalizeWhatsAppNumber, buildWhatsAppInvoiceMessage } from "./whatsappUtils.js";
import { buildCsv } from "./csvExportUtils.js";
import {
  Search, Printer, Eye, MessageCircle, Settings,
  RefreshCw, X, FileText, Receipt
} from "lucide-react";

const SALES_KEY = "alsyed_suite_sales";
const INVOICE_SETTINGS_KEY = "alsyed_suite_invoice_settings";
const BUSINESS_SETTINGS_KEY = "alsyed_suite_business_settings";

const defaults = {
  paper: "A4",
  customWidth: "80",
  customHeight: "200",
  orientation: "portrait",
  margin: "8",
  fontSize: "12"
};

const businessDefaults = {
  businessName: "Al Syed Business Suite",
  phone: "",
  address: "",
  currency: "PKR",
  dateFormat: "DD/MM/YYYY",
  invoiceFooter: "Thank you for your business!",
  receiptMessage: "We appreciate your trust."
};

function readSettings(key, fallback) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return { ...fallback, ...saved };
  } catch {
    return { ...fallback };
  }
}

function money(value, currency = "PKR") {
  const amount = Number(value || 0);
  const symbols = {
    PKR: "Rs.",
    USD: "$",
    AED: "AED",
    SAR: "SAR",
    GBP: "£"
  };

  return `${symbols[currency] || currency} ${amount.toLocaleString("en-PK", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  })}`;
}

const escapeHtml = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

const invoiceNumber = sale => sale?.id || "INVOICE";

function isInclusiveTaxSale(sale) {
  return Number(sale?.taxAmount || 0) > 0 &&
    String(sale?.taxMode || "exclusive").toLowerCase() === "inclusive";
}

function invoiceTaxableBase(sale) {
  const explicit = Number(sale?.taxableBase);
  if (Number.isFinite(explicit)) return Math.max(0, explicit);
  return Math.max(0, Number(sale?.total || 0) - Number(sale?.taxAmount || 0));
}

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

function formatDate(value, format) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();

  if (format === "MM/DD/YYYY") return `${month}/${day}/${year}`;
  if (format === "YYYY-MM-DD") return `${year}-${month}-${day}`;
  return `${day}/${month}/${year}`;
}

function invoiceHtml(sale, printSettings, business, branding = null) {
  const thermal = ["58mm", "80mm"].includes(printSettings.paper);
  const orientation = printSettings.orientation === "landscape"
    ? "landscape"
    : "portrait";

  const margin = Math.max(0, Number(printSettings.margin) || 0);
  const font = Math.min(24, Math.max(7, Number(printSettings.fontSize) || 12));
  const currency = business.currency || "PKR";
  const inclusiveTax = isInclusiveTaxSale(sale);
  const taxAmount = Number(sale.taxAmount || 0);

  const rows = (sale.items || []).map(item => `
    <tr>
      <td>
        ${escapeHtml(item.name || item.productName || "Product")}
        <small>${escapeHtml(item.code || "")}</small>
      </td>
      <td class="center">${Number(item.quantity || 0)}</td>
      <td class="right">${money(item.price, currency)}</td>
      <td class="right">${money(itemAmount(item), currency)}</td>
    </tr>
  `).join("");

  const businessName = business.businessName || "Business";
  const customLogoUrl = branding?.enabled && branding?.logoUrl ? branding.logoUrl : "";
  const footer = business.invoiceFooter || "Thank you for your business!";
  const receipt = business.receiptMessage || "";

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${escapeHtml(invoiceNumber(sale))}</title>
<style>
@page {
  size: ${paperSize(printSettings)} ${thermal ? "" : orientation};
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
.shop-info {
  text-align: center;
  padding: 13px 8px;
  line-height: 1.7;
  background: #f4f6fa;
  overflow-wrap: anywhere;
}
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
  overflow-wrap: anywhere;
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
    ${customLogoUrl ? `<img src="${escapeHtml(customLogoUrl)}" alt="Shop logo" style="display:block;max-width:180px;max-height:80px;object-fit:contain;margin:0 auto 8px;background:#fff;padding:4px;border-radius:6px">` : `<div class="brand-mark">AS</div><h1>AL SYED</h1><div style="letter-spacing:3px">BUSINESS SUITE</div><div class="tagline">One Platform. Complete Business Control.</div>`}
  </header>

  <section class="shop-info">
    <strong>${escapeHtml(businessName)}</strong>
    ${business.phone ? `<div>Phone: ${escapeHtml(business.phone)}</div>` : ""}
    ${business.address ? `<div>${escapeHtml(business.address)}</div>` : ""}
  </section>

  <div class="invoice-title">SALES INVOICE</div>

  <section class="details">
    <div>
      <div><strong>Invoice No:</strong> ${escapeHtml(invoiceNumber(sale))}</div>
      <div><strong>Customer:</strong> ${escapeHtml(sale.customer || "Walk-in Customer")}</div>
    </div>
    <div>
      <div><strong>Invoice Date:</strong> ${escapeHtml(formatDate(sale.date || sale.createdAt, business.dateFormat))}</div>
      ${sale.customerPhone || sale.customer_phone ? `<div><strong>Customer Phone:</strong> ${escapeHtml(sale.customerPhone || sale.customer_phone)}</div>` : ""}
      ${sale.customerAddress || sale.customer_address ? `<div><strong>Customer Address:</strong> ${escapeHtml(sale.customerAddress || sale.customer_address)}</div>` : ""}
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
    <div class="total-row"><span>${inclusiveTax ? "Subtotal (tax-inclusive)" : "Subtotal"}</span><strong>${money(sale.subtotal, currency)}</strong></div>
    <div class="total-row"><span>Discount</span><strong>${money(sale.discount, currency)}</strong></div>
    ${inclusiveTax ? `<div class="total-row"><span>Taxable Amount (after discount)</span><strong>${money(invoiceTaxableBase(sale), currency)}</strong></div>` : ""}
    ${taxAmount > 0 ? `<div class="total-row"><span>${escapeHtml(sale.taxLabel || "Tax")} (${Number(sale.taxRate || 0).toLocaleString("en-PK", { maximumFractionDigits: 4 })}% ${escapeHtml(sale.taxMode || "exclusive")}${inclusiveTax ? ", included in total" : ""})</span><strong>${money(taxAmount, currency)}</strong></div>` : ""}
    <div class="total-row grand"><span>Grand Total</span><strong>${money(sale.total, currency)}</strong></div>
    ${Array.isArray(sale.paymentHistory) && sale.paymentHistory.length > 1
      ? `<div class="total-row"><span>Payment Method</span><strong>Split payment</strong></div>${sale.paymentHistory.map(payment => `<div class="total-row"><span>${escapeHtml(String(payment.method || "other").replace(/_/g, " "))}</span><strong>${money(payment.amount, currency)}</strong></div>`).join("")}`
      : `<div class="total-row"><span>Payment Method</span><strong>${escapeHtml(sale.paymentMethod || "Not recorded")}</strong></div>`}
    <div class="total-row"><span>Amount Received</span><strong>${money(sale.received, currency)}</strong></div>
    <div class="total-row"><span>Remaining Balance</span><strong>${money(sale.remaining, currency)}</strong></div>
    ${Number(sale.change || 0) > 0 ? `<div class="total-row"><span>Change</span><strong>${money(sale.change, currency)}</strong></div>` : ""}
  </section>

  <footer class="footer">
    <strong>${escapeHtml(footer)}</strong>
    ${receipt ? `<div>${escapeHtml(receipt)}</div>` : ""}
    <div>Powered by Al Syed Group</div>
    <div>Al Syed Business Suite</div>
  </footer>
</div>
</body>
</html>`;
}

export default function Invoices({ branchId = "", branchIsDefault = false }) {
  const [sales, setSales] = useState([]);
  const [returns, setReturns] = useState([]);
  const [exchanges, setExchanges] = useState([]);
  const [storeCredits, setStoreCredits] = useState([]);
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [businessSettingsStatus, setBusinessSettingsStatus] = useState("loading");
  const [branding, setBranding] = useState(null);

  const [settings, setSettings] = useState(() =>
    readSettings(INVOICE_SETTINGS_KEY, defaults)
  );

  const [business, setBusiness] = useState(() =>
    readSettings(BUSINESS_SETTINGS_KEY, businessDefaults)
  );

  const loadSales = async () => {
    if (!branchId) {
      setSales([]);
      setCloudStatus("error");
      return;
    }
    setCloudStatus("loading");
    try {
      const [saved, cloudReturns, cloudExchanges, cloudCredits] = await Promise.all([
        getCloudBranchSales(branchId),
        getCloudBranchSalesReturns(branchId),
        getCloudBranchSalesExchanges(branchId),
        getCloudBranchStoreCredits(branchId)
      ]);
      setSales(Array.isArray(saved) ? saved : []);
      setReturns(Array.isArray(cloudReturns) ? cloudReturns : []);
      setExchanges(Array.isArray(cloudExchanges) ? cloudExchanges : []);
      setStoreCredits(Array.isArray(cloudCredits) ? cloudCredits : []);
      setCloudStatus("ready");
    } catch (error) {
      setSales([]);
      setReturns([]);
      setExchanges([]);
      setStoreCredits([]);
      setCloudStatus("error");
      console.error("Cloud invoice and transaction history load failed:", error);
    }
  };

  const loadBusinessSettings = async () => {
    const session = getCloudSessionContext();
    if (!session.online) {
      setBusiness(readSettings(BUSINESS_SETTINGS_KEY, businessDefaults));
      setBusinessSettingsStatus("offline");
      return;
    }

    setBusinessSettingsStatus("loading");
    try {
      const saved = await getCloudBusinessSettings();
      if (!saved) {
        setBusiness(readSettings(BUSINESS_SETTINGS_KEY, businessDefaults));
        setBusinessSettingsStatus("missing");
        return;
      }
      const cached = readSettings(BUSINESS_SETTINGS_KEY, businessDefaults);
      const cloud = saved || {};
      const next = {
        ...businessDefaults,
        ...cached,
        ...cloud,
        businessName: cloud.businessName || cached.businessName || businessDefaults.businessName,
        phone: cloud.phone ?? cached.phone ?? "",
        address: cloud.address ?? cached.address ?? "",
        currency: cloud.currency ?? cached.currency ?? businessDefaults.currency,
        dateFormat: cloud.dateFormat ?? cached.dateFormat ?? businessDefaults.dateFormat,
        invoiceFooter: cloud.invoiceFooter ?? cached.invoiceFooter ?? businessDefaults.invoiceFooter,
        receiptMessage: cloud.receiptMessage ?? cached.receiptMessage ?? businessDefaults.receiptMessage
      };
      setBusiness(next);
      localStorage.setItem(BUSINESS_SETTINGS_KEY, JSON.stringify(next));
      setBusinessSettingsStatus("ready");
    } catch (error) {
      console.error("Cloud business settings load failed:", error);
      setBusiness(readSettings(BUSINESS_SETTINGS_KEY, businessDefaults));
      setBusinessSettingsStatus("error");
    }
  };

  useEffect(() => {
    let active = true;
    let brandingRequestVersion = 0;
    const loadBusinessBranding = async () => {
      const version = ++brandingRequestVersion;
      setBranding(null);
      const session = getCloudSessionContext();
      if (!session.online) return;
      try {
        const result = await getCloudBusinessBranding();
        if (active && version === brandingRequestVersion) {
          setBranding(result?.enabled ? result : null);
        }
      } catch {
        if (active && version === brandingRequestVersion) setBranding(null);
      }
    };

    loadSales();
    loadBusinessSettings();
    loadBusinessBranding();

    const refresh = () => loadSales();
    const refreshSettings = () => loadBusinessSettings();

    window.addEventListener("salesUpdated", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("businessSettingsUpdated", refreshSettings);
    window.addEventListener("businessBrandingUpdated", loadBusinessBranding);
    window.addEventListener("businessContextChanged", loadBusinessBranding);

    return () => {
      active = false;
      brandingRequestVersion += 1;
      window.removeEventListener("salesUpdated", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("businessSettingsUpdated", refreshSettings);
      window.removeEventListener("businessBrandingUpdated", loadBusinessBranding);
      window.removeEventListener("businessContextChanged", loadBusinessBranding);
    };
  }, [branchId, branchIsDefault]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter(sale => {
      const remaining = sale.remaining !== undefined && sale.remaining !== null
        ? Number(sale.remaining || 0)
        : Math.max(0, Number(sale.total || 0) - Number(sale.received || 0));
      const received = Number(sale.received || 0);
      const matchesPayment = paymentFilter === "all" ||
        (paymentFilter === "paid" && remaining <= 0) ||
        (paymentFilter === "partial" && remaining > 0 && received > 0) ||
        (paymentFilter === "unpaid" && remaining > 0 && received <= 0);
      const matchesSearch = !q || [
        sale.id, sale.customer, sale.date, sale.createdAt, sale.paymentMethod
      ].some(value => String(value ?? "").toLowerCase().includes(q));
      return matchesPayment && matchesSearch;
    }).slice().sort((a, b) =>
      new Date(b.date || b.createdAt || 0).getTime() - new Date(a.date || a.createdAt || 0).getTime()
    );
  }, [sales, search, paymentFilter]);

  const exportVisibleInvoices = () => {
    if (cloudStatus !== "ready" || !filtered.length) return;
    const rows = [
      ["Invoice Number", "Invoice Date", "Customer", "Total (PKR)", "Received (PKR)", "Remaining (PKR)", "Payment Method", "Item Count"],
      ...filtered.map(sale => [
        invoiceNumber(sale),
        sale.date || sale.createdAt || "",
        sale.customer || "Walk-in Customer",
        Number(sale.total || 0),
        Number(sale.received || 0),
        sale.remaining !== undefined && sale.remaining !== null
          ? Number(sale.remaining || 0)
          : Math.max(0, Number(sale.total || 0) - Number(sale.received || 0)),
        sale.paymentMethod || "",
        Array.isArray(sale.items) ? sale.items.length : 0
      ])
    ];
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const dateLabel = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-invoices-" + (branchId || "branch") + "-" + dateLabel + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const updateSetting = (key, value) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    localStorage.setItem(INVOICE_SETTINGS_KEY, JSON.stringify(next));
  };

  const printInvoice = sale => {
    const win = window.open("", "_blank", "width=900,height=700");

    if (!win) {
      alert("Please allow pop-ups for this website.");
      return;
    }

    win.document.open();
    win.document.write(invoiceHtml(sale, settings, business, branding));
    win.document.close();
    win.focus();
    win.onload = () => win.print();
  };

  const shareWhatsApp = sale => {
    const enteredPhone = window.prompt(
      "Customer WhatsApp number (include country code if outside Pakistan):",
      sale.customerPhone || ""
    );
    if (enteredPhone === null) return;

    const recipient = normalizeWhatsAppNumber(enteredPhone);
    if (!recipient) {
      alert("Valid WhatsApp number enter karein. Pakistan number 03XXXXXXXXX ya 923XXXXXXXXX format mein ho sakta hai.");
      return;
    }

    const text = buildWhatsAppInvoiceMessage({
      sale,
      business,
      invoiceNumber,
      formatDate,
      money
    });

    window.open(
      `https://wa.me/${recipient}?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const selectedReturns = selected
    ? returns.filter(item => String(item.saleId) === String(selected.id))
    : [];
  const selectedExchanges = selected
    ? exchanges.filter(item => String(item.saleId) === String(selected.id))
    : [];
  const selectedCredits = selected
    ? storeCredits.filter(item => String(item.saleId) === String(selected.cloudSaleId || ""))
    : [];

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
        <button style={ui.refreshButton} onClick={() => { loadSales(); loadBusinessSettings(); }}>
          <RefreshCw size={17}/> Refresh
        </button>
      </div>

      <div role="status" style={{ margin: "12px 0", padding: "10px 13px", borderRadius: 9, background: cloudStatus === "ready" ? "#ecfdf5" : "#fff7ed", color: cloudStatus === "ready" ? "#065f46" : "#9a3412", fontSize: 13 }}>
        {cloudStatus === "ready" ? "Cloud invoice history connected • Invoices are loaded from Supabase." : cloudStatus === "loading" ? "Cloud invoice history loading..." : "Cloud invoice history unavailable. Online login and selected branch required."}
      </div>
      {businessSettingsStatus !== "ready" && (
        <div role="status" style={{ margin: "10px 0", padding: "10px 13px", borderRadius: 9, background: "#fff7ed", color: "#9a3412", fontSize: 12 }}>
          {businessSettingsStatus === "loading"
            ? "Business invoice profile loading from cloud..."
            : businessSettingsStatus === "offline"
              ? "Offline: invoice profile is using this device's saved copy."
              : "Cloud business profile unavailable. Invoice details are using this device's saved copy; refresh the page after reconnecting."}
        </div>
      )}
      <div style={ui.stats}>
        <div className="panel" style={ui.stat}>
          <Receipt size={23}/>
          <span>Total Invoices</span>
          <strong>{sales.length}</strong>
        </div>
        <div className="panel" style={ui.stat}>
          <FileText size={23}/>
          <span>Total Invoice Sales</span>
          <strong>{money(totalAmount, business.currency)}</strong>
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
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-secondary, #64748b)" }}>
            Payment status
            <select aria-label="Filter invoices by payment status" style={ui.control} value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)}>
              <option value="all">All invoices</option>
              <option value="paid">Paid</option>
              <option value="partial">Partially paid</option>
              <option value="unpaid">Unpaid</option>
            </select>
          </label>
          <span style={{ fontSize: 12, color: "var(--text-secondary, #64748b)" }}>{filtered.length} shown / {sales.length} total</span>
          <button style={ui.settingsButton} onClick={exportVisibleInvoices} disabled={cloudStatus !== "ready" || !filtered.length} title="Export currently visible invoices to CSV">
            <FileText size={17}/> Export Visible CSV
          </button>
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
                  <td>{formatDate(sale.date || sale.createdAt, business.dateFormat)}</td>
                  <td>{money(sale.total, business.currency)}</td>
                  <td>{money(sale.received, business.currency)}</td>
                  <td>{money(sale.remaining, business.currency)}</td>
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
                {branding?.enabled && branding?.logoUrl ? (
                  <img src={branding.logoUrl} alt="Shop logo" style={{ display: "block", maxWidth: 150, maxHeight: 90, objectFit: "contain", margin: "0 auto 8px", background: "#fff", padding: 5, borderRadius: 6 }} />
                ) : (
                  <>
                    <div style={ui.logo}>AS</div>
                    <div style={ui.previewBrand}>AL SYED</div>
                    <div style={ui.previewSuite}>BUSINESS SUITE</div>
                    <div style={ui.tagline}>One Platform. Complete Business Control.</div>
                  </>
                )}
              </div>

              <div style={ui.shopInfo}>
                <strong>{business.businessName || "Business"}</strong>
                {business.phone && <div>Phone: {business.phone}</div>}
                {business.address && <div>{business.address}</div>}
              </div>

              <h3 style={ui.invoiceTitle}>SALES INVOICE</h3>

              <div style={ui.details}>
                <div>
                  <div><strong>Invoice No:</strong> {invoiceNumber(selected)}</div>
                  <div><strong>Customer:</strong> {selected.customer || "Walk-in Customer"}</div>
                </div>
                <div>
                  <div><strong>Date:</strong> {formatDate(selected.date || selected.createdAt, business.dateFormat)}</div>
                  {(selected.customerPhone || selected.customer_phone) && <div><strong>Customer Phone:</strong> {selected.customerPhone || selected.customer_phone}</div>}
                  {(selected.customerAddress || selected.customer_address) && <div><strong>Customer Address:</strong> {selected.customerAddress || selected.customer_address}</div>}
                </div>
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
                        <td>{money(item.price, business.currency)}</td>
                        <td>{money(itemAmount(item), business.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={ui.previewTotals}>
                <div><span>{isInclusiveTaxSale(selected) ? "Subtotal (tax-inclusive)" : "Subtotal"}</span><strong>{money(selected.subtotal, business.currency)}</strong></div>
                <div><span>Discount</span><strong>{money(selected.discount, business.currency)}</strong></div>
                {isInclusiveTaxSale(selected) && (
                  <div><span>Taxable Amount (after discount)</span><strong>{money(invoiceTaxableBase(selected), business.currency)}</strong></div>
                )}
                {Number(selected.taxAmount || 0) > 0 && (
                  <div><span>{selected.taxLabel || "Tax"} ({Number(selected.taxRate || 0).toLocaleString("en-PK", { maximumFractionDigits: 4 })}% {selected.taxMode || "exclusive"}{isInclusiveTaxSale(selected) ? ", included in total" : ""})</span><strong>{money(selected.taxAmount, business.currency)}</strong></div>
                )}
                <div style={ui.grand}><span>Grand Total</span><strong>{money(selected.total, business.currency)}</strong></div>
                <div><span>Payment Method</span><strong>{(selected.paymentHistory || []).length > 1 ? "Split payment" : selected.paymentMethod || "Not recorded"}</strong></div>
                {(selected.paymentHistory || []).length > 1 && (selected.paymentHistory || []).map(payment => (
                  <div key={"payment-method-" + payment.id}><span>{String(payment.method || "other").replace(/_/g, " ").replace(/^./, value => value.toUpperCase())}</span><strong>{money(payment.amount, business.currency)}</strong></div>
                ))}
                <div><span>Cash / Gateway Received</span><strong>{money((selected.paymentHistory || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0), business.currency)}</strong></div>
                <div><span>Store Credit Applied</span><strong>{money(selected.storeCreditApplied || 0, business.currency)}</strong></div>
                {Number(selected.received || 0) - (selected.paymentHistory || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0) - Number(selected.storeCreditApplied || 0) > 0.01 && <div><span>Earlier Received (no payment detail)</span><strong>{money(Math.max(0, Number(selected.received || 0) - (selected.paymentHistory || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0) - Number(selected.storeCreditApplied || 0)), business.currency)}</strong><small>Legacy invoice amount; not added to cash ledger by this audit.</small></div>}
                <div><span>Total Paid / Applied</span><strong>{money(selected.received, business.currency)}</strong></div>
                <div><span>Remaining Balance</span><strong>{money(selected.remaining, business.currency)}</strong></div>
              </div>

              <div style={ui.previewFooter}>
                <strong>{business.invoiceFooter || "Thank you for your business!"}</strong>
                {business.receiptMessage && <div>{business.receiptMessage}</div>}
                <div>Powered by Al Syed Group</div>
                <div>Al Syed Business Suite</div>
              </div>
            </div>

            <section style={{ marginTop: 18, padding: 14, border: "1px solid #dce2eb", borderRadius: 10 }}>
              <h4 style={{ margin: "0 0 12px", color: "#172844" }}>Cloud transaction history</h4>
              {selectedReturns.length === 0 && selectedExchanges.length === 0 && selectedCredits.length === 0 && (
                <p style={ui.muted}>Is invoice ke saath abhi koi cloud return, exchange ya store-credit record nahi hai.</p>
              )}
              {selectedReturns.map(item => (
                <div key={"return-" + item.id} style={{ padding: "10px 0", borderTop: "1px solid #e5e9f0" }}>
                  <strong>Return · {money(item.amount, business.currency)}</strong>
                  <div style={ui.muted}>{formatDate(item.date, business.dateFormat)} · {item.reason} · Due adjustment {money(item.appliedToDue, business.currency)} · Refund {money(item.refundAmount, business.currency)} ({item.refundStatus})</div>
                </div>
              ))}
              {selectedExchanges.map(item => (
                <div key={"exchange-" + item.id} style={{ padding: "10px 0", borderTop: "1px solid #e5e9f0" }}>
                  <strong>{item.exchangeNumber} · Exchange</strong>
                  <div style={ui.muted}>{formatDate(item.date, business.dateFormat)} · Returned {money(item.returnValue, business.currency)} · Replacement {money(item.replacementValue, business.currency)} · Paid {money(item.paymentReceived, business.currency)} · New due {money(item.newDue, business.currency)}</div>
                </div>
              ))}
              {selectedCredits.map(item => (
                <div key={"credit-" + item.cloudCreditId} style={{ padding: "10px 0", borderTop: "1px solid #e5e9f0" }}>
                  <strong>Store credit · {item.exchangeId || item.cloudCreditId}</strong>
                  <div style={ui.muted}>Issued {money(item.amount, business.currency)} · Remaining {money(item.remaining, business.currency)} · Status {item.status}</div>
                  {(item.history || []).map(tx => (
                    <div key={tx.id} style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                      {tx.type} · {money(tx.amount, business.currency)} · Balance {money(tx.balanceAfter, business.currency)} · {formatDate(tx.date, business.dateFormat)}
                    </div>
                  ))}
                </div>
              ))}
            </section>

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
  shopInfo: {
    textAlign: "center", padding: 13, background: "#f4f6fa",
    lineHeight: 1.7, overflowWrap: "anywhere", fontSize: 13
  },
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
    fontSize: 12, lineHeight: 1.8, overflowWrap: "anywhere"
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
