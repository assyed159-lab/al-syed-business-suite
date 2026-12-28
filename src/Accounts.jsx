
import React, { useEffect, useMemo, useState } from "react";
import { Wallet, TrendingUp, TrendingDown, Users, Truck, Receipt, CalendarDays } from "lucide-react";
import {
  getCloudBranchSales,
  getCloudBranchSalesReturns,
  getCloudBranchExpenses,
  getCloudBranchPurchases,
  getCloudBranchSupplierPayments,
  getCloudCashLedgerEntries
} from "./supabase.js";
import { calculateReceivedForPeriod, calculateSalesPaymentDetailGap, calculateExpenseLedgerDetailGap } from "./paymentReportUtils.js";
import { publishAppMessage } from "./MessageCenter.jsx";
import { buildCsv } from "./csvExportUtils.js";

const money = value =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK", {
    maximumFractionDigits: 2
  });

function getRecordDate(record) {
  if (record?.createdAt) {
    const date = new Date(record.createdAt);
    if (!Number.isNaN(date.getTime())) return date;
  }

  if (record?.date) {
    const value = String(record.date);
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (match) {
      return new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3])
      );
    }

    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }

  return null;
}

function isInRange(record, start, end) {
  const date = getRecordDate(record);
  if (!date) return false;

  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return day >= start && day <= end;
}

function StatCard({ title, value, icon: Icon, color, note }) {
  return (
    <div
      style={{
        background: "var(--card-bg, #fff)",
        border: "1px solid var(--border-color, #e5e7eb)",
        borderRadius: 12,
        padding: 16,
        minWidth: 0
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            background: color + "18",
            color,
            borderRadius: 10,
            padding: 10,
            display: "flex"
          }}
        >
          <Icon size={21} />
        </div>
        <span style={{ color: "var(--text-secondary, #64748b)", fontSize: 13 }}>
          {title}
        </span>
      </div>

      <h2 style={{ margin: "14px 0 5px", fontSize: 22, overflowWrap: "anywhere" }}>
        {money(value)}
      </h2>

      {note && (
        <small style={{ color: "var(--text-secondary, #64748b)" }}>
          {note}
        </small>
      )}
    </div>
  );
}

export default function Accounts({ branchId = "", branchIsDefault = false, user }) {
  const [period, setPeriod] = useState("month");

  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [supplierPayments, setSupplierPayments] = useState([]);
  const [salesReturns, setSalesReturns] = useState([]);
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [cloudError, setCloudError] = useState("");

  useEffect(() => {
    let active = true;
    if (!branchId) {
      setCloudStatus("error");
      setCloudError("Pehle branch select karein.");
      return () => { active = false; };
    }
    setCloudStatus("loading");
    setCloudError("");
    Promise.all([
      getCloudBranchSales(branchId),
      getCloudBranchSalesReturns(branchId),
      getCloudBranchExpenses(branchId),
      getCloudBranchPurchases(branchId),
      getCloudBranchSupplierPayments(branchId),
      getCloudCashLedgerEntries(branchId)
    ]).then(([nextSales, nextReturns, nextExpenses, nextPurchases, nextPayments, nextLedger]) => {
      if (!active) return;
      setSales(nextSales || []);
      setSalesReturns(nextReturns || []);
      setExpenses(nextExpenses || []);
      setPurchases(nextPurchases || []);
      setSupplierPayments(nextPayments || []);
      setLedgerEntries(nextLedger || []);
      setCloudStatus("ready");
    }).catch(error => {
      if (!active) return;
      setCloudError(error?.message || "Cloud accounts data load nahi ho saka.");
      setCloudStatus("error");
    });
    return () => { active = false; };
  }, [branchId]);

  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);

  if (period === "today") {
    start.setTime(
      new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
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

  const filteredSupplierPayments = useMemo(
    () => supplierPayments.filter(item => isInRange(item, start, end)),
    [supplierPayments, period]
  );

  const totalSales = filteredSales.reduce(
    (sum, item) => sum + Number(item.total || 0), 0
  );

  // Attribute initial receipts to invoice dates and later customer
  // collections to their actual payment dates; reconstruct returns safely.
  const salesReceived = calculateReceivedForPeriod({
    sales,
    returns: salesReturns,
    isInRange: record => isInRange(record, start, end)
  });

  const customerDue = filteredSales.reduce(
    (sum, item) => sum + Number(item.remaining || 0), 0
  );

  const grossProfit = filteredSales.reduce(
    (sum, item) =>
      sum + Number(
        item.profit ?? (
          Number(item.total || 0) - Number(item.cost || 0)
        )
      ),
    0
  );

  const totalExpenses = filteredExpenses.reduce(
    (sum, item) => sum + Number(item.amount || 0), 0
  );

  const purchaseTotal = filteredPurchases.reduce(
    (sum, item) => sum + Number(item.total || 0), 0
  );

  const purchasePaid = filteredPurchases.reduce(
    (sum, item) => sum + Number(item.paid || 0), 0
  );

  const supplierPaymentTotal = filteredSupplierPayments.reduce(
    (sum, item) => sum + Number(item.amount || 0), 0
  );

  const netProfit = grossProfit - totalExpenses;

  const recordedCashMovement = ledgerEntries.reduce((sum, entry) => {
    const amount = Number(entry.amount || 0);
    return sum + (entry.direction === "in" ? amount : -amount);
  }, 0);
  const ledgerBalances = ledgerEntries.reduce((summary, entry) => {
    const method = String(entry.paymentMethod || entry.payment_method || "other").toLowerCase();
    summary[method] = (summary[method] || 0) + (entry.direction === "in" ? Number(entry.amount || 0) : -Number(entry.amount || 0));
    return summary;
  }, {});
  const purchasePaymentDetailGap = purchases.reduce((sum, item) => sum + Number(item.paymentDetailGap || 0), 0);
  const salesPaymentDetailGap = calculateSalesPaymentDetailGap(sales);
  const expenseLedgerDetailGap = calculateExpenseLedgerDetailGap(expenses, ledgerEntries);
  useEffect(() => {
    if (cloudStatus !== "ready") return;
    const scope = { userId: user?.user?.id || user?.id || "local", businessId: user?.business_id || "default" };
    const notices = [
      { id: "accounts-sales-payment-detail-gap", amount: salesPaymentDetailGap, title: "Sales receipts without payment detail", message: "Yeh amount sales invoices mein received record hai, lekin matching cloud payment-event detail nahi mili. Isay cash, JazzCash, Easypaisa ya bank balance mein assume nahi kiya gaya aur cash ledger mein add nahi kiya gaya." },
      { id: "accounts-purchase-payment-detail-gap", amount: purchasePaymentDetailGap, title: "Earlier purchase payments without detail", message: "Yeh paid amounts purchases mein maujood hain, lekin matching supplier payment allocation record nahi mila. Cash ledger mein add nahi kiye gaye." },
      { id: "accounts-expense-ledger-detail-gap", amount: expenseLedgerDetailGap, title: "Expenses without matching cash-ledger detail", message: "Yeh expenses record mein maujood hain, lekin matching audited Money Out entry verify nahi hui. Is amount ko kisi payment method ya cash balance mein assume nahi kiya gaya." }
    ];
    notices.forEach(notice => {
      if (notice.amount > 0.01) publishAppMessage(`${money(notice.amount)} — ${notice.message}`, { scope, id: notice.id, title: notice.title, type: "warning", source: "Accounts reconciliation" });
    });
  }, [cloudStatus, branchId, user?.user?.id, user?.id, user?.business_id, salesPaymentDetailGap, purchasePaymentDetailGap, expenseLedgerDetailGap]);


  const allPurchaseDue = purchases.reduce(
    (sum, item) => sum + Number(item.remaining || 0), 0
  );

  const allSupplierPayments = supplierPayments.reduce(
    (sum, item) => sum + Number(item.amount || 0), 0
  );

  const supplierDue = allPurchaseDue;

  const recentTransactions = ledgerEntries
    .filter(item => isInRange(item, start, end))
    .map(item => ({
      id: item.id,
      type: item.type || item.entry_type || "Ledger Entry",
      detail: item.referenceLabel || item.reference || item.party || item.party_label || "—",
      amount: Number(item.amount || 0),
      date: getRecordDate(item),
      direction: item.direction
    }))
    .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
    .slice(0, 20);

  function exportAccountReport() {
    if (cloudStatus !== "ready") return;
    const periodLabel = period === "today" ? "Today" : period === "all" ? "All Time" : "This Month";
    const dateLabel = date => date ? new Intl.DateTimeFormat("en-PK", {
      timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(date) : "";
    const rows = [
      ["Record Type", "Date", "Transaction Type", "Direction", "Payment Method", "Amount (PKR)", "Metric", "Value"],
      ["Report", "", periodLabel, "", "", "", "Branch ID", branchId],
      ["Summary", "", "", "", "", "", "Total Sales", totalSales],
      ["Summary", "", "", "", "", "", "Sales Received", salesReceived],
      ["Summary", "", "", "", "", "", "Customer Outstanding", customerDue],
      ["Summary", "", "", "", "", "", "Gross Profit", grossProfit],
      ["Summary", "", "", "", "", "", "Total Expenses", totalExpenses],
      ["Summary", "", "", "", "", "", "Net Profit", netProfit],
      ["Summary", "", "", "", "", "", "Supplier Purchases", purchaseTotal],
      ["Summary", "", "", "", "", "", "Paid on Purchases", purchasePaid],
      ["Summary", "", "", "", "", "", "Supplier Payments", supplierPaymentTotal],
      ["Summary", "", "", "", "", "", "Supplier Outstanding", supplierDue],
      ["Summary", "", "", "", "", "", "Cloud Ledger Net Movement", recordedCashMovement],
      ...ledgerEntries.filter(item => isInRange(item, start, end)).map(item => [
        "Ledger Entry",
        dateLabel(getRecordDate(item)),
        item.type || item.entry_type || "Ledger Entry",
        item.direction || "",
        item.paymentMethod || item.payment_method || "other",
        Number(item.amount || 0),
        "Entry ID",
        item.id || ""
      ])
    ];
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-accounts-" + (branchId || "branch") + "-" + period + "-" + date + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Accounts Overview</h2>
          <p style={{ color: "var(--text-secondary, #64748b)", margin: "6px 0 0" }}>
            Business income, expenses, profit and outstanding balances.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <select
            value={period}
            onChange={event => setPeriod(event.target.value)}
            style={{
              padding: "10px 14px",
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
          <button
            type="button"
            onClick={exportAccountReport}
            disabled={cloudStatus !== "ready"}
            style={{
              padding: "10px 14px", borderRadius: 8, border: "1px solid #0f766e",
              background: cloudStatus === "ready" ? "#0f766e" : "#94a3b8",
              color: "#fff", fontWeight: 700, cursor: cloudStatus === "ready" ? "pointer" : "not-allowed"
            }}
          >Export Accounts CSV</button>
        </div>
      </div>

      {cloudStatus === "loading" && <p role="status">Cloud accounts data loading...</p>}
      {cloudStatus === "error" && <p role="alert" style={{ color: "#b91c1c" }}>Cloud accounts unavailable: {cloudError}</p>}
      {cloudStatus === "ready" && salesPaymentDetailGap > 0.01 && (
        <div role="status" style={{ padding: 14, border: "1px solid #f0d7a8", borderRadius: 10, background: "#fff8e9", color: "#805b1d" }}>
          <strong>Sales receipts without payment detail: {money(salesPaymentDetailGap)}</strong>
          <div>Yeh amount sales invoices mein received record hai, lekin matching cloud payment-event detail nahi mili. Isay cash, JazzCash, Easypaisa ya bank balance mein assume nahi kiya gaya aur cash ledger mein add nahi kiya gaya.</div>
        </div>
      )}
      {cloudStatus === "ready" && purchasePaymentDetailGap > 0.01 && (
        <div role="status" style={{ padding: 14, border: "1px solid #f0d7a8", borderRadius: 10, background: "#fff8e9", color: "#805b1d" }}>
          <strong>Earlier purchase payments without detail: {money(purchasePaymentDetailGap)}</strong>
          <div>Yeh paid amounts purchases mein maujood hain, lekin matching supplier payment allocation record nahi mila. Cash ledger mein add nahi kiye gaye.</div>
        </div>
      )}
      {cloudStatus === "ready" && expenseLedgerDetailGap > 0.01 && (
        <div role="status" style={{ padding: 14, border: "1px solid #f0d7a8", borderRadius: 10, background: "#fff8e9", color: "#805b1d" }}>
          <strong>Expenses without matching cash-ledger detail: {money(expenseLedgerDetailGap)}</strong>
          <div>Yeh expenses record mein maujood hain, lekin matching audited Money Out entry verify nahi hui. Is amount ko kisi payment method ya cash balance mein assume nahi kiya gaya.</div>
        </div>
      )}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 14
        }}
      >
        <StatCard title="Total Sales" value={totalSales} icon={TrendingUp} color="#2563eb" />
        <StatCard title="Sales Received" value={salesReceived} icon={Wallet} color="#16a34a" note="Received amount after returned change" />
        <StatCard title="Customer Outstanding" value={customerDue} icon={Users} color="#d97706" />
        <StatCard title="Gross Profit" value={grossProfit} icon={TrendingUp} color="#0891b2" />
        <StatCard title="Total Expenses" value={totalExpenses} icon={Receipt} color="#dc2626" />
        <StatCard title="Net Profit" value={netProfit} icon={Wallet} color="#16a34a" note="Gross profit minus operating expenses" />
        <StatCard title="Supplier Purchases" value={purchaseTotal} icon={Truck} color="#7c3aed" />
        <StatCard title="Paid on Purchases" value={purchasePaid} icon={Wallet} color="#0d9488" />
        <StatCard title="Supplier Payments" value={supplierPaymentTotal} icon={TrendingDown} color="#ea580c" />
        <StatCard title="Supplier Outstanding" value={supplierDue} icon={Truck} color="#b45309" note="Overall outstanding balance" />
        <StatCard title="Cloud Ledger Net Movement" value={recordedCashMovement} icon={Wallet} color="#475569" note="Posted server-side cash ledger only" />
      </div>

      {cloudStatus === "ready" && (
        <section style={{ background: "var(--card-bg, #fff)", border: "1px solid var(--border-color, #e5e7eb)", borderRadius: 12, padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Actual Cloud Ledger Balances</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
            {["cash", "jazzcash", "easypaisa", "bank", "card", "other"].map(method => (
              <div key={method}><small style={{ textTransform: "capitalize" }}>{method === "cash" ? "Physical Cash" : method}</small><h3>{money(ledgerBalances[method] || 0)}</h3></div>
            ))}
          </div>
        </section>
      )}
      <section
        style={{
          background: "var(--card-bg, #fff)",
          border: "1px solid var(--border-color, #e5e7eb)",
          borderRadius: 12,
          padding: 16
        }}
      >
        <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <CalendarDays size={19} /> Recent Account Activity
        </h3>

        {recentTransactions.length === 0 ? (
          <p style={{ color: "var(--text-secondary, #64748b)" }}>
            Is period mein abhi koi transaction record nahi hai.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 550 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>
                  <th style={{ padding: 10 }}>Date</th>
                  <th style={{ padding: 10 }}>Type</th>
                  <th style={{ padding: 10 }}>Details</th>
                  <th style={{ padding: 10, textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {recentTransactions.map((item, index) => (
                  <tr key={`${item.type}-${item.id}-${index}`} style={{ borderBottom: "1px solid var(--border-color, #e5e7eb)" }}>
                    <td style={{ padding: 10, whiteSpace: "nowrap" }}>
                      {item.date ? item.date.toLocaleDateString() : "—"}
                    </td>
                    <td style={{ padding: 10 }}>{item.type}</td>
                    <td style={{ padding: 10 }}>{item.detail}</td>
                    <td
                      style={{
                        padding: 10,
                        textAlign: "right",
                        whiteSpace: "nowrap",
                        color: item.direction === "in" ? "#16a34a" : "#dc2626"
                      }}
                    >
                      {item.direction === "in" ? "+" : "-"}{money(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div
        style={{
          background: "var(--card-bg, #fff)",
          border: "1px solid var(--border-color, #e5e7eb)",
          borderRadius: 12,
          padding: 16
        }}
      >
        <h3 style={{ marginTop: 0 }}>Important Account Notes</h3>
        <ul style={{ paddingLeft: 20, lineHeight: 1.8, color: "var(--text-secondary, #64748b)" }}>
          <li>Net profit = sales gross profit minus operating expenses.</li>
          <li>Supplier purchases and supplier payments are cash outflows; they are not subtracted again from net profit.</li>
          <li>Cash, JazzCash, Easypaisa, bank and card balances below are calculated only from posted cloud ledger entries.</li>
          <li>Ledger balance is not a physical cash count; use Cash Register daily closing to compare actual counted balances.</li>
          <li>Supplier outstanding equals purchase invoices remaining; supplier payments are already reflected in those remaining balances.</li>
        </ul>
      </div>
    </div>
  );
}
