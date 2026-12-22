
import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  TrendingUp,
  Receipt,
  ShoppingBag,
  Wallet,
  CalendarDays,
  Package,
  Truck,
  FileSpreadsheet,
  FileText,
  Printer,
  MessageCircle
} from "lucide-react";
import {
  getCashRegisterTransactions,
  getCloudCashLedgerEntries,
  getCloudBranchExpenses,
  getCloudBranchSales,
  getCloudBranchSalesReturns,
  getCloudBranchSalesExchanges,
  getCloudBranchPurchases,
  getCloudBranchSupplierPayments,
  getCloudBranchProducts,
  getCloudBusinessSettings,
  getDailyWhatsAppReportSettings,
  saveDailyWhatsAppReportSettings
} from "./supabase.js";
import { calculateReceivedForPeriod } from "./paymentReportUtils.js";
import { calculatePaidRefundTotal, calculateReceiptBreakdown } from "./receiptBreakdownUtils.js";
import { getStoreCreditApplications, summarizeStoreCreditApplications } from "./storeCreditReportUtils.js";
import { buildCashMovementLedger, summarizeCashMovementLedger } from "./cashMovementLedgerUtils.js";
import { getRecordDate, isInRange } from "./reportDateUtils.js";
import { calculateCurrentCustomerOutstanding } from "./customerOutstandingReportUtils.js";
import { calculatePeriodSalesAndProfit, prepareCloudDashboardRecords } from "./periodSalesProfitUtils.js";
import { normalizeWhatsAppNumber } from "./whatsappUtils.js";
import { buildWhatsAppBusinessReportMessage, getStockAlertSnapshot } from "./reportWhatsAppUtils.js";

const money = value =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK", {
    maximumFractionDigits: 2
  });

function csvCell(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCSV(rows, filename) {
  const csv = "\uFEFF" + rows
    .map(row => row.map(csvCell).join(","))
    .join("\r\n");

  const blob = new Blob([csv], {
    type: "text/csv;charset=utf-8;"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}

function ReportCard({ title, value, icon: Icon, color }) {
  return (
    <div style={{
      background: "var(--card-bg, #fff)",
      border: "1px solid var(--border-color, #e5e7eb)",
      borderRadius: 12,
      padding: 16,
      minWidth: 0
    }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: 10
      }}>
        <div style={{
          color,
          background: color + "18",
          borderRadius: 9,
          padding: 9,
          display: "flex"
        }}>
          <Icon size={20} />
        </div>
        <span style={{
          color: "var(--text-secondary, #64748b)",
          fontSize: 13
        }}>
          {title}
        </span>
      </div>

      <h2 style={{
        margin: "14px 0 0",
        fontSize: 22,
        overflowWrap: "anywhere"
      }}>
        {money(value)}
      </h2>
    </div>
  );
}

export default function Reports({ branchId = "", branchIsDefault = false, canExport = true }) {
  const [period, setPeriod] = useState("month");
  const [manualTransactions, setManualTransactions] = useState([]);
  const [manualLedgerError, setManualLedgerError] = useState("");
  const [cloudLedgerEntries, setCloudLedgerEntries] = useState([]);
  const [cloudLedgerStatus, setCloudLedgerStatus] = useState("loading");
  const [cloudLedgerError, setCloudLedgerError] = useState("");
  const [cloudExpenses, setCloudExpenses] = useState([]);
  const [cloudExpensesStatus, setCloudExpensesStatus] = useState("loading");
  const [sales, setSales] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [supplierPayments, setSupplierPayments] = useState([]);
  const [products, setProducts] = useState([]);
  const [salesReturns, setSalesReturns] = useState([]);
  const [salesExchanges, setSalesExchanges] = useState([]);
  const [cloudBusinessStatus, setCloudBusinessStatus] = useState("loading");
  const [cloudBusinessError, setCloudBusinessError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [businessName, setBusinessName] = useState("Al Syed Business");
  const [dailyReportSettingsVisible, setDailyReportSettingsVisible] = useState(false);
  const [dailyReportSettings, setDailyReportSettings] = useState({ recipientPhone: "", enabled: false, sendTime: "21:00" });
  const [dailyReportSettingsBusy, setDailyReportSettingsBusy] = useState(false);
  const [dailyReportSettingsStatus, setDailyReportSettingsStatus] = useState("");

  useEffect(() => {
    let active = true;
    getDailyWhatsAppReportSettings()
      .then(settings => {
        if (!active || !settings) return;
        setDailyReportSettingsVisible(true);
        setDailyReportSettings({ recipientPhone: settings.recipientPhone, enabled: settings.enabled, sendTime: settings.sendTime });
      })
      .catch(error => {
        if (active) setDailyReportSettingsStatus(error?.message || "Daily report settings load nahi ho sakin.");
      });
    return () => { active = false; };
  }, [branchId]);

  const handleSaveDailyReportSettings = async () => {
    setDailyReportSettingsBusy(true);
    setDailyReportSettingsStatus("");
    try {
      const saved = await saveDailyWhatsAppReportSettings(dailyReportSettings);
      if (saved) setDailyReportSettings({
        recipientPhone: saved.recipient_phone || dailyReportSettings.recipientPhone,
        enabled: saved.enabled === true,
        sendTime: String(saved.send_time || dailyReportSettings.sendTime).slice(0, 5)
      });
      setDailyReportSettingsStatus(dailyReportSettings.enabled
        ? "Daily report schedule save ho gaya. Automatic delivery tab shuru hogi jab platform WhatsApp sender aur scheduler activate honge."
        : "Daily WhatsApp report schedule band kar diya gaya hai.");
    } catch (error) {
      setDailyReportSettingsStatus(error?.message || "Settings save nahi ho sakin.");
    } finally {
      setDailyReportSettingsBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    getCloudBusinessSettings()
      .then(settings => {
        if (active && settings?.businessName) setBusinessName(settings.businessName);
      })
      .catch(error => console.error("Report business name load failed:", error));
    return () => { active = false; };
  }, [branchId]);

  useEffect(() => {
    const refresh = () => setRefreshKey(value => value + 1);
    window.addEventListener("salesUpdated", refresh);
    window.addEventListener("returnsUpdated", refresh);
    window.addEventListener("expensesUpdated", refresh);
    window.addEventListener("purchaseUpdated", refresh);
    window.addEventListener("cashLedgerUpdated", refresh);
    return () => {
      window.removeEventListener("salesUpdated", refresh);
      window.removeEventListener("returnsUpdated", refresh);
      window.removeEventListener("expensesUpdated", refresh);
      window.removeEventListener("purchaseUpdated", refresh);
      window.removeEventListener("cashLedgerUpdated", refresh);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setManualLedgerError("");
    getCashRegisterTransactions(branchId)
      .then(rows => { if (active) setManualTransactions(Array.isArray(rows) ? rows : []); })
      .catch(error => {
        if (active) {
          setManualTransactions([]);
          setManualLedgerError(error?.message || "Approved cash requests load nahi ho sakin.");
        }
      });
    return () => { active = false; };
  }, [branchId, refreshKey]);

  useEffect(() => {
    let active = true;
    setCloudLedgerStatus("loading");
    setCloudLedgerError("");
    getCloudCashLedgerEntries(branchId)
      .then(rows => {
        if (!active) return;
        setCloudLedgerEntries(Array.isArray(rows) ? rows : []);
        setCloudLedgerStatus("ready");
      })
      .catch(error => {
        if (!active) return;
        setCloudLedgerEntries([]);
        setCloudLedgerStatus("error");
        setCloudLedgerError(error?.message || "Cloud cash ledger load nahi ho saka.");
      });
    return () => { active = false; };
  }, [branchId, refreshKey]);

  useEffect(() => {
    let active = true;
    setCloudExpensesStatus("loading");
    getCloudBranchExpenses(branchId)
      .then(rows => {
        if (!active) return;
        setCloudExpenses(Array.isArray(rows) ? rows : []);
        setCloudExpensesStatus("ready");
      })
      .catch(error => {
        if (!active) return;
        setCloudExpenses([]);
        setCloudExpensesStatus("error");
        console.error("Cloud expenses report load failed:", error);
      });
    return () => { active = false; };
  }, [branchId, refreshKey]);

  const expenses = cloudExpenses;

  useEffect(() => {
    let active = true;
    if (!branchId) {
      setCloudBusinessStatus("error");
      setCloudBusinessError("Pehle branch select karein.");
      return () => { active = false; };
    }
    setCloudBusinessStatus("loading");
    setCloudBusinessError("");
    Promise.all([
      getCloudBranchSales(branchId),
      getCloudBranchSalesReturns(branchId),
      getCloudBranchSalesExchanges(branchId),
      getCloudBranchPurchases(branchId),
      getCloudBranchSupplierPayments(branchId),
      getCloudBranchProducts(branchId)
    ]).then(([nextSales, nextReturns, nextExchanges, nextPurchases, nextPayments, nextProducts]) => {
      if (!active) return;
      const normalized = prepareCloudDashboardRecords({
        sales: nextSales,
        returns: nextReturns,
        exchanges: nextExchanges
      });
      setSales(normalized.sales);
      setSalesReturns(normalized.returns);
      setSalesExchanges(normalized.exchanges);
      setPurchases(nextPurchases || []);
      setSupplierPayments(nextPayments || []);
      setProducts(nextProducts || []);
      setCloudBusinessStatus("ready");
    }).catch(error => {
      if (!active) return;
      setCloudBusinessError(error?.message || "Cloud report data load nahi ho saka.");
      setCloudBusinessStatus("error");
    });
    return () => { active = false; };
  }, [branchId, refreshKey]);

  const cloudBusinessBanner = cloudBusinessStatus === "loading"
    ? "Cloud sales, purchases aur supplier records load ho rahe hain..."
    : cloudBusinessStatus === "error" ? cloudBusinessError : "";

  const today = new Date();

  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    1
  );

  const end = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0
  );

  if (period === "today") {
    start.setTime(
      new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate()
      ).getTime()
    );
    end.setTime(start.getTime());
  } else if (period === "all") {
    start.setTime(new Date(2000, 0, 1).getTime());
    end.setTime(new Date(2100, 0, 1).getTime());
  }

  const filteredSales = useMemo(
    () => sales.filter(item => isInRange(item, start, end)),
    [sales, period]
  );

  const filteredExpenses = useMemo(
    () => expenses.filter(item => isInRange(item, start, end)),
    [expenses, period]
  );

  const filteredPurchases = useMemo(
    () => purchases.filter(item => isInRange(item, start, end)),
    [purchases, period]
  );

  const filteredPayments = useMemo(
    () => supplierPayments.filter(item => isInRange(item, start, end)),
    [supplierPayments, period]
  );

  const filteredReturns = useMemo(
    () => salesReturns.filter(item => isInRange(item, start, end)),
    [salesReturns, period]
  );
  const returnTotal = filteredReturns.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const refundTotal = calculatePaidRefundTotal(
    salesReturns,
    record => isInRange(record, start, end)
  );

  const salesPeriodTotals = calculatePeriodSalesAndProfit({
    sales,
    returns: salesReturns,
    exchanges: salesExchanges,
    isInRange: record => isInRange(record, start, end)
  });
  const totalSales = salesPeriodTotals.revenue;

  const received = calculateReceivedForPeriod({
    sales,
    returns: salesReturns,
    manualTransactions,
    isInRange: record => isInRange(record, start, end)
  });

  const receiptBreakdown = calculateReceiptBreakdown({
    sales,
    returns: salesReturns,
    isInRange: record => isInRange(record, start, end)
  });
  const storeCreditApplications = getStoreCreditApplications(
    sales,
    record => isInRange(record, start, end)
  );
  const storeCreditAppliedTotal = summarizeStoreCreditApplications(storeCreditApplications);
  const cashMovements = buildCashMovementLedger({
    sales,
    purchases,
    expenses,
    supplierPayments,
    returns: salesReturns,
    manualTransactions,
    isInRange: record => isInRange(record, start, end)
  });
  const cashMovementSummary = summarizeCashMovementLedger(cashMovements);
  const filteredCloudLedger = useMemo(
    () => cloudLedgerEntries.filter(item => isInRange({ date: item.date }, start, end)),
    [cloudLedgerEntries, period]
  );
  const cloudLedgerSummary = summarizeCashMovementLedger(filteredCloudLedger);




  // Current outstanding includes unpaid invoices from every reporting period.
  const customerDue = calculateCurrentCustomerOutstanding(sales);

  const grossProfit = salesPeriodTotals.profit;

  const expenseTotal = filteredExpenses.reduce(
    (sum, item) => sum + Number(item.amount || 0), 0
  );

  const purchaseTotal = filteredPurchases.reduce(
    (sum, item) => sum + Number(item.total || 0), 0
  );

  const purchasePaid = filteredPurchases.reduce(
    (sum, item) => sum + Number(item.paid || 0), 0
  );

  const supplierPaymentTotal = filteredPayments.reduce(
    (sum, item) => sum + Number(item.amount || 0), 0
  );

  const netProfit = grossProfit - expenseTotal;

  const totalItemsSold = filteredSales.reduce(
    (sum, sale) => sum + (sale.items || []).reduce(
      (itemSum, item) => itemSum + Math.max(0, Number(item.quantity || 0) - Number(item.returnedQuantity || 0)), 0
    ), 0
  );

  const productSummary = {};

  filteredSales.forEach(sale => {
    (sale.items || []).forEach(item => {
      const name = item.name || item.code || "Unnamed Item";

      if (!productSummary[name]) {
        productSummary[name] = {
          name,
          quantity: 0,
          revenue: 0
        };
      }

      const soldQuantity = Math.max(0, Number(item.quantity || 0) - Number(item.returnedQuantity || 0));
      const originalQuantity = Number(item.quantity || 0);
      const originalRevenue = Number(item.total ?? (Number(item.price || 0) * originalQuantity));
      const returnedRevenue = originalQuantity > 0 ? originalRevenue / originalQuantity * Number(item.returnedQuantity || 0) : 0;
      productSummary[name].quantity += soldQuantity;
      productSummary[name].revenue += Math.max(0, originalRevenue - returnedRevenue);
    });
  });

  const topProducts = Object.values(productSummary)
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 10);

  const activity = [
    ...filteredSales.map(item => ({
      id: item.id,
      type: "Sale",
      detail: item.customer || "Customer",
      amount: Number(item.total || 0) + Number(item.returnedTotal || 0),
      date: getRecordDate(item)
    })),
    ...filteredExpenses.map(item => ({
      id: item.id,
      type: "Expense",
      detail: item.description || item.category || "Expense",
      amount: Number(item.amount || 0),
      date: getRecordDate(item)
    })),
    ...filteredPurchases.map(item => ({
      id: item.id,
      type: "Purchase",
      detail: item.supplier || "Supplier",
      amount: Number(item.total || 0),
      date: getRecordDate(item)
    })),
    ...filteredPayments.map(item => ({
      id: item.id,
      type: "Supplier Payment",
      detail: item.supplier || "Supplier",
      amount: Number(item.amount || 0),
      date: getRecordDate(item)
    })),
    ...filteredReturns.map(item => ({
      id: item.id,
      type: "Sales Return",
      detail: (item.saleId || "Invoice") + " - " + (item.customer || "Customer"),
      amount: -Number(item.amount || 0),
      date: getRecordDate(item)
    })),
    ...storeCreditApplications.map(item => ({
      id: item.id,
      type: "Store Credit Applied (Non-cash)",
      detail: (item.saleId || "Invoice") + " - " + item.customer,
      amount: item.amount,
      date: getRecordDate(item)
    }))
  ]
    .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
    .slice(0, 30);

  const periodLabel = {
    today: "Today",
    month: "This Month",
    all: "All Time"
  }[period];

  const handleExcelExport = () => {
    const rows = [
      ["AL SYED BUSINESS SUITE"],
      ["Business Reports"],
      ["Report Period", periodLabel],
      ["Generated On", new Date().toLocaleString()],
      [],
      ["FINANCIAL SUMMARY"],
      ["Report", "Amount (PKR)"],
      ["Total Sales", totalSales],
      ["Sales Received", received],
      ["Customer Outstanding", customerDue],
      ["Store Credit Applied (Non-cash)", storeCreditAppliedTotal],
      ["Recorded Cash In (reconstructed)", cashMovementSummary.cashIn],
      ["Recorded Cash Out (reconstructed)", cashMovementSummary.cashOut],
      ["Net Recorded Cash Movement (reconstructed)", cashMovementSummary.net],
      [],
      ["CASH MOVEMENT LEDGER (RECONSTRUCTED FROM LOCAL RECORDS)"],
      ["Date", "Type", "Direction", "Reference", "Party", "Method", "Amount (PKR)", "Source"],
      ...cashMovements.map(item => [
        item.date ? new Date(item.date).toLocaleString() : "",
        item.type, item.direction, item.reference, item.party, item.paymentMethod, item.amount, item.source
      ]),
      [],
      ["STORE CREDIT APPLICATIONS (NON-CASH)"],
      ["Date", "Invoice", "Customer", "Amount (PKR)"],
      ...storeCreditApplications.map(item => [
        item.date ? new Date(item.date).toLocaleDateString() : "",
        item.saleId,
        item.customer,
        item.amount
      ]),
      [],
      ["RECEIPTS BY PAYMENT METHOD"],
      ["Method", "Received (PKR)", "Refunded (PKR)", "Net (PKR)"],
      ...receiptBreakdown.map(item => [item.method, item.received, item.refunded, item.net]),
      ["Sales Returns", returnTotal],
      ["Customer Refunds", refundTotal],
      ["Gross Profit", grossProfit],
      ["Operating Expenses", expenseTotal],
      ["Net Profit", netProfit],
      ["Supplier Purchases", purchaseTotal],
      ["Paid on Purchases", purchasePaid],
      ["Supplier Payments (additional)", supplierPaymentTotal],
      ["Total Supplier Cash Paid", purchasePaid + supplierPaymentTotal],
      [],
      ["BUSINESS COUNTS"],
      ["Total Orders", filteredSales.length],
      ["Items Sold (after returns)", totalItemsSold],
      ["Return Records", filteredReturns.length],
      ["Expense Entries", filteredExpenses.length],
      ["Purchase Entries", filteredPurchases.length],
      [],
      ["BEST SELLING PRODUCTS"],
      ["Product", "Quantity Sold", "Sales Value (PKR)"],
      ...topProducts.map(item => [
        item.name,
        item.quantity,
        item.revenue
      ]),
      [],
      ["RECENT BUSINESS ACTIVITY"],
      ["Date", "Type", "Details", "Amount (PKR)"],
      ...activity.map(item => [
        item.date ? item.date.toLocaleDateString() : "",
        item.type,
        item.detail,
        item.amount
      ]),
      [],
      ["REPORT NOTES"],
      ["Net profit is gross profit minus operating expenses."],
      ["Paid on purchases is the initial purchase payment; supplier payments are later additional payments."],
      ["Total supplier cash paid adds both amounts without treating purchase value as cash paid."],
      ["Sales totals and profit reflect returns saved against the original invoice; return activity is listed on its actual return date."],
      ["Returns are currently stored in this browser and are not synchronized across devices."],
      ["Cash and bank balances are not calculated because transactions do not identify payment method."],
      ["Store credit applications reduce customer dues but are non-cash and are excluded from receipts by payment method."]
    ];

    const filename = `Al-Syed-Reports-${period}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

    downloadCSV(rows, filename);
  };

  const handleWhatsAppReport = () => {
    if (cloudBusinessStatus !== "ready" || cloudExpensesStatus !== "ready") {
      window.alert("Pehle cloud report data complete load hone dein.");
      return;
    }
    const enteredPhone = window.prompt(
      "Owner WhatsApp number enter karein (Pakistan: 03XXXXXXXXX ya 923XXXXXXXXX):",
      ""
    );
    if (enteredPhone === null) return;
    const recipient = normalizeWhatsAppNumber(enteredPhone);
    if (!recipient) {
      window.alert("Valid WhatsApp number enter karein.");
      return;
    }
    const message = buildWhatsAppBusinessReportMessage({
      businessName,
      periodLabel,
      generatedAt: new Date(),
      metrics: {
        totalSales,
        received,
        customerDue,
        returnTotal,
        refundTotal,
        grossProfit,
        expenseTotal,
        netProfit,
        purchaseTotal,
        purchasePaid,
        supplierPaymentTotal,
        totalSupplierCashPaid: purchasePaid + supplierPaymentTotal,
        orders: filteredSales.length,
        itemsSold: totalItemsSold,
        expenseEntries: filteredExpenses.length,
        purchaseEntries: filteredPurchases.length,
        returnEntries: filteredReturns.length,
        ...getStockAlertSnapshot(products),
        cashIn: cloudLedgerStatus === "ready" ? cloudLedgerSummary.cashIn : null,
        cashOut: cloudLedgerStatus === "ready" ? cloudLedgerSummary.cashOut : null,
        cashNet: cloudLedgerStatus === "ready" ? cloudLedgerSummary.net : null
      },
      cashLedgerStatus: cloudLedgerStatus
    });
    window.open(
      `https://wa.me/${recipient}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <style>{`
        @media print {
          @page {
            size: A4;
            margin: 12mm;
          }

          body {
            background: #fff !important;
            color: #111 !important;
          }

          .sidebar,
          .topbar,
          .mobile-menu-overlay,
          footer,
          .report-actions {
            display: none !important;
          }

          .main {
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
          }

          .app {
            display: block !important;
          }

          .panel {
            break-inside: avoid;
            box-shadow: none !important;
            background: #fff !important;
            color: #111 !important;
          }

          table {
            font-size: 10px !important;
          }

          button,
          select {
            display: none !important;
          }
        }
      `}</style>

      <section>
        <h2 style={{ margin: 0 }}>Business Reports</h2>
        <p style={{
          color: "var(--text-secondary, #64748b)",
          margin: "6px 0 14px"
        }}>
          Sales, profit, expenses, purchases and product performance.
        </p>

        <select
          value={period}
          onChange={event => setPeriod(event.target.value)}
          style={{
            width: "100%",
            padding: 12,
            borderRadius: 8,
            border: "1px solid var(--border-color, #d1d5db)",
            background: "var(--card-bg, #fff)",
            color: "inherit"
          }}
        >
          <option value="today">Today</option>
          <option value="month">This Month</option>
          <option value="all">All Time</option>
        </select>

        {canExport && (
        <div
          className="report-actions"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            marginTop: 14
          }}
        >
          <button
            type="button"
            onClick={handlePrint}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "11px 15px",
              border: 0,
              borderRadius: 8,
              background: "#2563eb",
              color: "#fff",
              cursor: "pointer",
              fontWeight: 600
            }}
          >
            <FileText size={18} />
            Download PDF
          </button>

          <button
            type="button"
            onClick={handleWhatsAppReport}
            disabled={cloudBusinessStatus !== "ready" || cloudExpensesStatus !== "ready"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "11px 15px",
              border: 0,
              borderRadius: 8,
              background: "#16a34a",
              color: "#fff",
              cursor: cloudBusinessStatus !== "ready" || cloudExpensesStatus !== "ready" ? "not-allowed" : "pointer",
              opacity: cloudBusinessStatus !== "ready" || cloudExpensesStatus !== "ready" ? 0.55 : 1,
              fontWeight: 600
            }}
          >
            <MessageCircle size={18} />
            Share WhatsApp Report
          </button>

          <button
            type="button"
            onClick={handleExcelExport}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "11px 15px",
              border: 0,
              borderRadius: 8,
              background: "#15803d",
              color: "#fff",
              cursor: "pointer",
              fontWeight: 600
            }}
          >
            <FileSpreadsheet size={18} />
            Export Excel
          </button>

          <button
            type="button"
            onClick={handlePrint}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "11px 15px",
              border: 0,
              borderRadius: 8,
              background: "#475569",
              color: "#fff",
              cursor: "pointer",
              fontWeight: 600
            }}
          >
            <Printer size={18} />
            Print Report
          </button>
        </div>
        )}
      </section>

      {dailyReportSettingsVisible && (
        <section className="panel">
          <h3 style={{ marginTop: 0 }}>Automatic Daily WhatsApp Report</h3>
          <p style={{ color: "var(--text-secondary, #64748b)", fontSize: 13 }}>
            Owner ke WhatsApp par tamam active branches ka consolidated daily report. Time Pakistan Standard Time (Asia/Karachi) ke mutabiq hai.
          </p>
          <label style={{ display: "block", marginBottom: 6 }}>Owner WhatsApp Number</label>
          <input type="tel" value={dailyReportSettings.recipientPhone}
            onChange={event => setDailyReportSettings(current => ({ ...current, recipientPhone: event.target.value }))}
            placeholder="03XXXXXXXXX ya 923XXXXXXXXX"
            style={{ width: "100%", maxWidth: 420, padding: 11, borderRadius: 8, border: "1px solid var(--border-color, #d1d5db)", background: "var(--card-bg, #fff)", color: "inherit" }} />
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14, marginTop: 12 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input type="checkbox" checked={dailyReportSettings.enabled}
                onChange={event => setDailyReportSettings(current => ({ ...current, enabled: event.target.checked }))} />
              Enable daily report
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
              Send time (Pakistan)
              <input type="time" value={dailyReportSettings.sendTime}
                onChange={event => setDailyReportSettings(current => ({ ...current, sendTime: event.target.value }))}
                style={{ padding: 9, borderRadius: 8, border: "1px solid var(--border-color, #d1d5db)", background: "var(--card-bg, #fff)", color: "inherit" }} />
            </label>
            <button type="button" onClick={handleSaveDailyReportSettings} disabled={dailyReportSettingsBusy}
              style={{ padding: "10px 16px", border: 0, borderRadius: 8, background: "#2563eb", color: "#fff", cursor: dailyReportSettingsBusy ? "wait" : "pointer", opacity: dailyReportSettingsBusy ? 0.65 : 1, fontWeight: 600 }}>
              {dailyReportSettingsBusy ? "Saving..." : "Save Daily Report Settings"}
            </button>
          </div>
          {dailyReportSettingsStatus && <p role="status" style={{ marginBottom: 0, fontSize: 13, color: "var(--text-secondary, #64748b)" }}>{dailyReportSettingsStatus}</p>}
        </section>
      )}

      <section style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
        gap: 14
      }}>
        <ReportCard title="Total Sales" value={totalSales} icon={TrendingUp} color="#2563eb" />
        <ReportCard title="Sales Received" value={received} icon={Wallet} color="#16a34a" />
        <ReportCard title="Customer Outstanding" value={customerDue} icon={Receipt} color="#d97706" />
        <ReportCard title="Sales Returns" value={returnTotal} icon={Receipt} color="#dc2626" />
        <ReportCard title="Customer Refunds" value={refundTotal} icon={Wallet} color="#b91c1c" />
        <ReportCard title="Gross Profit" value={grossProfit} icon={BarChart3} color="#0891b2" />
        <ReportCard title="Operating Expenses" value={expenseTotal} icon={Receipt} color="#dc2626" />
        <ReportCard title="Net Profit" value={netProfit} icon={TrendingUp} color="#16a34a" />
        <ReportCard title="Supplier Purchases" value={purchaseTotal} icon={ShoppingBag} color="#7c3aed" />
        <ReportCard title="Paid on Purchases" value={purchasePaid} icon={Wallet} color="#0d9488" />
        <ReportCard title="Additional Supplier Payments" value={supplierPaymentTotal} icon={Truck} color="#ea580c" />
        <ReportCard title="Total Supplier Cash Paid" value={purchasePaid + supplierPaymentTotal} icon={Wallet} color="#0f766e" />
      </section>

      {cloudBusinessBanner && <p role={cloudBusinessStatus === "error" ? "alert" : "status"} style={{ color: cloudBusinessStatus === "error" ? "#b91c1c" : "var(--text-secondary, #64748b)" }}>{cloudBusinessBanner}</p>}
      <section className="panel">
        <h3 style={{ marginTop: 0 }}>Receipts by Payment Method</h3>
        <p style={{ color: "var(--text-secondary, #64748b)", fontSize: 13 }}>
          Actual recorded collections minus recorded refunds. This is not a live cash-drawer or bank balance.
        </p>
        {receiptBreakdown.length === 0 ? (
          <p>No payment records found for this period.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 520, borderCollapse: "collapse" }}>
              <thead><tr style={{ textAlign: "left" }}>
                <th style={{ padding: 10 }}>Method</th>
                <th style={{ padding: 10, textAlign: "right" }}>Received</th>
                <th style={{ padding: 10, textAlign: "right" }}>Refunded</th>
                <th style={{ padding: 10, textAlign: "right" }}>Net</th>
              </tr></thead>
              <tbody>
                {receiptBreakdown.map(item => (
                  <tr key={item.method} style={{ borderTop: "1px solid var(--border-color, #e5e7eb)" }}>
                    <td style={{ padding: 10 }}>{item.method}</td>
                    <td style={{ padding: 10, textAlign: "right" }}>{money(item.received)}</td>
                    <td style={{ padding: 10, textAlign: "right" }}>{money(item.refunded)}</td>
                    <td style={{ padding: 10, textAlign: "right", fontWeight: 700 }}>{money(item.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h3 style={{ marginTop: 0 }}>Authoritative Cloud Cash Ledger</h3>
        <p style={{ color: "var(--text-secondary, #64748b)", fontSize: 13 }}>
          Supabase ke posted financial transactions: POS receipts, purchase payments, supplier payments aur approved cash register movements. Yeh server-side atomic records hain aur legacy local reconstruction se alag dikhaye gaye hain.
        </p>
        {cloudLedgerStatus === "loading" && <p>Cloud ledger loading...</p>}
        {cloudLedgerStatus === "error" && <p role="status" style={{ color: "#b91c1c", fontSize: 13 }}>Cloud ledger unavailable: {cloudLedgerError}</p>}
        {cloudLedgerStatus === "ready" && <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
            <div><small>Cloud Money In</small><h3>{money(cloudLedgerSummary.cashIn)}</h3></div>
            <div><small>Cloud Money Out</small><h3>{money(cloudLedgerSummary.cashOut)}</h3></div>
            <div><small>Cloud Net Movement</small><h3>{money(cloudLedgerSummary.net)}</h3></div>
          </div>
          {filteredCloudLedger.length === 0 ? <p style={{ color: "var(--text-secondary, #64748b)" }}>Is period mein koi posted cloud ledger entry nahi.</p> : <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse" }}>
              <thead><tr style={{ textAlign: "left" }}>
                <th style={{ padding: 9 }}>Date</th><th style={{ padding: 9 }}>Type</th>
                <th style={{ padding: 9 }}>Reference / Party</th><th style={{ padding: 9 }}>Method</th>
                <th style={{ padding: 9 }}>Direction</th><th style={{ padding: 9, textAlign: "right" }}>Amount</th>
              </tr></thead>
              <tbody>{filteredCloudLedger.slice(0, 200).map(item => <tr key={item.id} style={{ borderTop: "1px solid var(--border-color, #e5e7eb)" }}>
                <td style={{ padding: 9 }}>{item.date ? new Date(item.date).toLocaleString("en-PK") : "—"}</td>
                <td style={{ padding: 9 }}>{String(item.type || "").replaceAll("_", " ")}</td>
                <td style={{ padding: 9 }}>{item.referenceLabel || "—"} {item.party ? "· " + item.party : ""}</td>
                <td style={{ padding: 9 }}>{item.paymentMethod}</td>
                <td style={{ padding: 9, color: item.direction === "in" ? "#047857" : "#b91c1c" }}>{item.direction === "in" ? "Money In" : "Money Out"}</td>
                <td style={{ padding: 9, textAlign: "right" }}>{money(item.amount)}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </>}
      </section>

      <section className="panel">
        <h3 style={{ marginTop: 0 }}>Cash Movement Ledger (Reconstructed)</h3>
        <p style={{ color: "var(--text-secondary, #64748b)", fontSize: 13 }}>
          Historical cash movements reconstructed from saved invoices, collections, operating expenses, purchase payments, supplier payments, completed refunds and approved cash requests. Pending manual refunds and unapproved cash requests are excluded. This is not yet a live or cloud-atomic cash drawer ledger; payment methods not saved on older records show as Unspecified.
        </p>
        {manualLedgerError && <p role="status" style={{ color: "#b45309", fontSize: 13 }}>Approved cash requests load nahi ho sakin: {manualLedgerError}. Baqi local records report mein shamil hain.</p>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
          <div><small>Recorded In</small><h3>{money(cashMovementSummary.cashIn)}</h3></div>
          <div><small>Recorded Out</small><h3>{money(cashMovementSummary.cashOut)}</h3></div>
          <div><small>Net Movement</small><h3>{money(cashMovementSummary.net)}</h3></div>
        </div>
        {cashMovements.length > 0 && <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse" }}>
            <thead><tr style={{ textAlign: "left" }}>
              <th style={{ padding: 9 }}>Date</th><th style={{ padding: 9 }}>Type</th>
              <th style={{ padding: 9 }}>Reference / Party</th><th style={{ padding: 9 }}>Method</th>
              <th style={{ padding: 9 }}>Direction</th><th style={{ padding: 9, textAlign: "right" }}>Amount</th>
            </tr></thead>
            <tbody>{cashMovements.slice().reverse().slice(0, 100).map(item => <tr key={item.id} style={{ borderTop: "1px solid var(--border-color, #e5e7eb)" }}>
              <td style={{ padding: 9 }}>{item.date ? new Date(item.date).toLocaleString() : "—"}</td>
              <td style={{ padding: 9 }}>{item.type}</td>
              <td style={{ padding: 9 }}>{item.reference} {item.party ? "· " + item.party : ""}</td>
              <td style={{ padding: 9 }}>{item.paymentMethod}</td>
              <td style={{ padding: 9, color: item.direction === "in" ? "#047857" : "#b91c1c" }}>{item.direction === "in" ? "Cash In" : "Cash Out"}</td>
              <td style={{ padding: 9, textAlign: "right" }}>{money(item.amount)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>

      <section className="panel">
        <h3 style={{ marginTop: 0 }}>Store Credit Applied (Non-cash)</h3>
        <p style={{ color: "var(--text-secondary, #64748b)", fontSize: 13 }}>
          Customer credit used against invoices. This reduces outstanding dues but is not cash received and is excluded from payment-method receipts.
        </p>
        <h2>{money(storeCreditAppliedTotal)}</h2>
        {storeCreditApplications.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 420, borderCollapse: "collapse" }}>
              <thead><tr style={{ textAlign: "left" }}>
                <th style={{ padding: 10 }}>Date</th><th style={{ padding: 10 }}>Invoice</th>
                <th style={{ padding: 10 }}>Customer</th><th style={{ padding: 10, textAlign: "right" }}>Applied</th>
              </tr></thead>
              <tbody>{storeCreditApplications.map((item, index) => (
                <tr key={item.id || index} style={{ borderTop: "1px solid var(--border-color, #e5e7eb)" }}>
                  <td style={{ padding: 10 }}>{item.date ? new Date(item.date).toLocaleDateString() : "—"}</td>
                  <td style={{ padding: 10 }}>{item.saleId || "—"}</td>
                  <td style={{ padding: 10 }}>{item.customer}</td>
                  <td style={{ padding: 10, textAlign: "right" }}>{money(item.amount)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      <section style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
        gap: 14
      }}>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Total Orders</h3>
          <h2>{filteredSales.length}</h2>
        </div>

        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Items Sold</h3>
          <h2>{totalItemsSold.toLocaleString("en-PK")}</h2>
        </div>

        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Expense Entries</h3>
          <h2>{filteredExpenses.length}</h2>
        </div>

        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Return Entries</h3>
          <h2>{filteredReturns.length}</h2>
        </div>

        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Purchase Entries</h3>
          <h2>{filteredPurchases.length}</h2>
        </div>
      </section>

      <section className="panel">
        <h3 style={{
          marginTop: 0,
          display: "flex",
          alignItems: "center",
          gap: 8
        }}>
          <Package size={20} /> Best Selling Products
        </h3>

        {topProducts.length === 0 ? (
          <p>No product sales found for this period.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{
              width: "100%",
              minWidth: 450,
              borderCollapse: "collapse"
            }}>
              <thead>
                <tr style={{ textAlign: "left" }}>
                  <th style={{ padding: 10 }}>Product</th>
                  <th style={{ padding: 10 }}>Quantity Sold</th>
                  <th style={{ padding: 10, textAlign: "right" }}>Sales Value</th>
                </tr>
              </thead>
              <tbody>
                {topProducts.map(item => (
                  <tr key={item.name} style={{
                    borderTop: "1px solid var(--border-color, #e5e7eb)"
                  }}>
                    <td style={{ padding: 10 }}>{item.name}</td>
                    <td style={{ padding: 10 }}>{item.quantity}</td>
                    <td style={{ padding: 10, textAlign: "right" }}>
                      {money(item.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h3 style={{
          marginTop: 0,
          display: "flex",
          alignItems: "center",
          gap: 8
        }}>
          <CalendarDays size={20} /> Recent Business Activity
        </h3>

        {activity.length === 0 ? (
          <p>No activity found for this period.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{
              width: "100%",
              minWidth: 550,
              borderCollapse: "collapse"
            }}>
              <thead>
                <tr style={{ textAlign: "left" }}>
                  <th style={{ padding: 10 }}>Date</th>
                  <th style={{ padding: 10 }}>Type</th>
                  <th style={{ padding: 10 }}>Details</th>
                  <th style={{ padding: 10, textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {activity.map((item, index) => (
                  <tr
                    key={`${item.type}-${item.id}-${index}`}
                    style={{
                      borderTop: "1px solid var(--border-color, #e5e7eb)"
                    }}
                  >
                    <td style={{ padding: 10, whiteSpace: "nowrap" }}>
                      {item.date ? item.date.toLocaleDateString() : "—"}
                    </td>
                    <td style={{ padding: 10 }}>{item.type}</td>
                    <td style={{ padding: 10 }}>{item.detail}</td>
                    <td style={{
                      padding: 10,
                      textAlign: "right",
                      whiteSpace: "nowrap"
                    }}>
                      {money(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h3 style={{ marginTop: 0 }}>Report Notes</h3>
        <ul style={{
          paddingLeft: 20,
          lineHeight: 1.8,
          color: "var(--text-secondary, #64748b)"
        }}>
          <li>Net profit is gross profit minus operating expenses.</li>
          <li>Supplier purchases and supplier payments are shown separately and are not deducted again from net profit.</li>
          <li>These reports use records saved in this browser's business data.</li>
          <li>Cash and bank balances are not calculated because existing transactions do not identify their payment method.</li>
          <li>Product sales are calculated from items recorded in completed sales.</li>
        </ul>
      </section>
    </div>
  );
}
