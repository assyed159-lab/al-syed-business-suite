
import React, { useMemo, useState } from "react";
import {
  BarChart3,
  TrendingUp,
  Receipt,
  ShoppingBag,
  Wallet,
  CalendarDays,
  Package,
  Truck
} from "lucide-react";
import { getData } from "./storage.js";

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

  const day = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );

  return day >= start && day <= end;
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

export default function Reports() {
  const [period, setPeriod] = useState("month");

  const sales = getData("sales", []);
  const expenses = getData("expenses", []);
  const purchases = getData("purchases", []);
  const supplierPayments = getData("supplier_payments", []);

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

  const totalSales = filteredSales.reduce(
    (sum, item) => sum + Number(item.total || 0), 0
  );

  const received = filteredSales.reduce(
    (sum, item) => sum + Number(item.received || 0), 0
  );

  const customerDue = filteredSales.reduce(
    (sum, item) => sum + Number(item.remaining || 0), 0
  );

  const grossProfit = filteredSales.reduce(
    (sum, item) => sum + Number(
      item.profit ?? (
        Number(item.total || 0) - Number(item.cost || 0)
      )
    ), 0
  );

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
      (itemSum, item) => itemSum + Number(item.quantity || 0), 0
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

      productSummary[name].quantity += Number(item.quantity || 0);
      productSummary[name].revenue += Number(
        item.total ?? (
          Number(item.price || 0) * Number(item.quantity || 0)
        )
      );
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
      amount: Number(item.total || 0),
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
    }))
  ]
    .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
    .slice(0, 30);

  return (
    <div style={{ display: "grid", gap: 20 }}>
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
      </section>

      <section style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
        gap: 14
      }}>
        <ReportCard title="Total Sales" value={totalSales} icon={TrendingUp} color="#2563eb" />
        <ReportCard title="Sales Received" value={received} icon={Wallet} color="#16a34a" />
        <ReportCard title="Customer Outstanding" value={customerDue} icon={Receipt} color="#d97706" />
        <ReportCard title="Gross Profit" value={grossProfit} icon={BarChart3} color="#0891b2" />
        <ReportCard title="Operating Expenses" value={expenseTotal} icon={Receipt} color="#dc2626" />
        <ReportCard title="Net Profit" value={netProfit} icon={TrendingUp} color="#16a34a" />
        <ReportCard title="Supplier Purchases" value={purchaseTotal} icon={ShoppingBag} color="#7c3aed" />
        <ReportCard title="Paid on Purchases" value={purchasePaid} icon={Wallet} color="#0d9488" />
        <ReportCard title="Supplier Payments" value={supplierPaymentTotal} icon={Truck} color="#ea580c" />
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
