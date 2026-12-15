
import React, { useEffect, useState } from "react";
import {
  LayoutDashboard, ShoppingCart, Package,
  Users, Truck, FileText, Wallet,
  Settings as SettingsIcon, TrendingUp, Store, Bell, ShoppingBag,
  Menu, X, LogOut, Database
} from "lucide-react";

import Login from "./Login.jsx";
import Inventory from "./Inventory.jsx";
import Sales from "./Sales.jsx";
import Expenses from "./Expenses.jsx";
import Invoices from "./Invoices.jsx";
import Purchases from "./Purchases.jsx";
import Customers from "./Customers.jsx";
import Suppliers from "./Suppliers.jsx";
import Accounts from "./Accounts.jsx";
import Reports from "./Reports.jsx";
import Backup from "./Backup.jsx";
import UserManagement from "./UserManagement.jsx";
import SettingsPage from "./Settings.jsx";
import { getData } from "./storage.js";

const SESSION_KEY = "alsyed_suite_session";
const USERS_KEY = "alsyed_suite_users";

const menu = [
  [LayoutDashboard, "Dashboard"],
  [ShoppingCart, "Sales & POS"],
  [Package, "Inventory"],
  [Wallet, "Expenses"],
  [ShoppingBag, "Purchases"],
  [Users, "Customers"],
  [Truck, "Suppliers"],
  [FileText, "Invoices"],
  [Wallet, "Accounts"],
  [TrendingUp, "Reports"],
  [Database, "Backup & Restore"],
  [Users, "User Management"],
  [SettingsIcon, "Settings"]
];

const staffPages = [
  "Dashboard",
  "Sales & POS",
  "Inventory",
  "Expenses",
  "Purchases",
  "Customers",
  "Suppliers",
  "Invoices"
];

const money = value =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK", {
    maximumFractionDigits: 2
  });

function getValidSession() {
  try {
    const saved = localStorage.getItem(SESSION_KEY);
    if (!saved) return null;

    const session = JSON.parse(saved);

    if (!session?.id || !session?.username || !session?.role) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }

    const users = JSON.parse(
      localStorage.getItem(USERS_KEY) || "[]"
    );

    const currentUser = users.find(item =>
      item.id === session.id &&
      item.active !== false &&
      item.username === session.username &&
      item.role === session.role
    );

    if (!currentUser) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }

    return {
      id: currentUser.id,
      username: currentUser.username,
      role: currentUser.role
    };
  } catch (error) {
    console.error("Session check failed:", error);
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

function getSaleDate(sale) {
  const value = sale.createdAt || sale.date;
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getExpenseDate(expense) {
  if (!expense.date) return null;

  const parts = expense.date.split("-").map(Number);

  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return null;
  }

  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function getSaleProfit(sale) {
  return Number(sale.profit || 0);
}

function sumSales(list) {
  return list.reduce(
    (sum, sale) => sum + Number(sale.total || 0), 0
  );
}

function sumProfit(list) {
  return list.reduce(
    (sum, sale) => sum + getSaleProfit(sale), 0
  );
}

function sumExpenses(list) {
  return list.reduce(
    (sum, expense) => sum + Number(expense.amount || 0), 0
  );
}

export default function App() {
  const [user, setUser] = useState(() => getValidSession());
  const [page, setPage] = useState("Dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [, setRefreshKey] = useState(0);

  const isAdmin = user?.role === "admin";

  const allowedMenu = isAdmin
    ? menu
    : menu.filter(([, name]) => staffPages.includes(name));

  const selectPage = name => {
    if (!isAdmin && !staffPages.includes(name)) {
      setPage("Dashboard");
      return;
    }

    setPage(name);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleLogout = () => {
    localStorage.removeItem(SESSION_KEY);
    setUser(null);
    setPage("Dashboard");
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    const closeOnEscape = event => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  useEffect(() => {
    const refreshData = () => setRefreshKey(value => value + 1);

    window.addEventListener("salesUpdated", refreshData);
    window.addEventListener("purchaseUpdated", refreshData);

    return () => {
      window.removeEventListener("salesUpdated", refreshData);
      window.removeEventListener("purchaseUpdated", refreshData);
    };
  }, []);

  if (!user) {
    return <Login onLogin={setUser} />;
  }

  const sales = JSON.parse(
    localStorage.getItem("alsyed_suite_sales") || "[]"
  );

  const expenses = getData("expenses", []);
  const products = getData("products", []);

  const now = new Date();

  const todaySales = sales.filter(sale => {
    const date = getSaleDate(sale);
    return date && date.toDateString() === now.toDateString();
  });

  const currentMonthSales = sales.filter(sale => {
    const date = getSaleDate(sale);

    return date &&
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth();
  });

  const lastMonthDate = new Date(
    now.getFullYear(),
    now.getMonth() - 1,
    1
  );

  const lastMonthSales = sales.filter(sale => {
    const date = getSaleDate(sale);

    return date &&
      date.getFullYear() === lastMonthDate.getFullYear() &&
      date.getMonth() === lastMonthDate.getMonth();
  });

  const todayExpenses = expenses.filter(expense => {
    const date = getExpenseDate(expense);
    return date && date.toDateString() === now.toDateString();
  });

  const currentMonthExpenses = expenses.filter(expense => {
    const date = getExpenseDate(expense);

    return date &&
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth();
  });

  const lastMonthExpenses = expenses.filter(expense => {
    const date = getExpenseDate(expense);

    return date &&
      date.getFullYear() === lastMonthDate.getFullYear() &&
      date.getMonth() === lastMonthDate.getMonth();
  });

  const totalRevenue = sumSales(sales);
  const todayRevenue = sumSales(todaySales);
  const currentRevenue = sumSales(currentMonthSales);
  const lastRevenue = sumSales(lastMonthSales);

  const todayProfit = sumProfit(todaySales);
  const currentProfit = sumProfit(currentMonthSales);
  const lastProfit = sumProfit(lastMonthSales);

  const todayExpenseTotal = sumExpenses(todayExpenses);
  const totalExpenseTotal = sumExpenses(expenses);
  const currentExpenseTotal = sumExpenses(currentMonthExpenses);
  const lastExpenseTotal = sumExpenses(lastMonthExpenses);

  const todayNetProfit = todayProfit - todayExpenseTotal;
  const currentNetProfit = currentProfit - currentExpenseTotal;
  const lastNetProfit = lastProfit - lastExpenseTotal;

  const totalOrders = sales.length;

  const totalCustomers = new Set(
    sales.map(s => s.customer?.trim()).filter(Boolean)
  ).size;

  const netDifference = currentNetProfit - lastNetProfit;

  const netGrowth = lastNetProfit !== 0
    ? (netDifference / Math.abs(lastNetProfit)) * 100
    : null;

  const comparisonMax = Math.max(
    currentRevenue,
    lastRevenue,
    Math.abs(currentNetProfit),
    Math.abs(lastNetProfit),
    1
  );

  const stats = [
    ["Total Revenue", money(totalRevenue)],
    ["Today's Sales", money(todayRevenue)],
    ["Today's Net Profit", money(todayNetProfit)],
    ["Current Month Net Profit", money(currentNetProfit)],
    ["Last Month Net Profit", money(lastNetProfit)],
    ["Total Expenses", money(totalExpenseTotal)],
    ["Total Orders", totalOrders],
    ["Total Customers", totalCustomers],
    ["Total Products", products.length]
  ];

  return (
    <div className="app">
      {mobileMenuOpen && (
        <button
          className="mobile-menu-overlay"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside className={`sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        <div className="brand">
          <div className="brand-logo">AS</div>
          <div>
            <h2>AL SYED</h2>
            <small>BUSINESS SUITE</small>
          </div>
          <button
            className="mobile-close-button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          >
            <X size={23} />
          </button>
        </div>

        <p className="menu-label">MAIN MENU</p>

        {allowedMenu.map(([Icon, name]) => (
          <button
            key={name}
            className={`nav-item ${page === name ? "active" : ""}`}
            onClick={() => selectPage(name)}
          >
            <Icon size={19} />
            <span>{name}</span>
          </button>
        ))}
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-heading">
            <button
              className="mobile-menu-button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={23} />
            </button>
            <div>
              <h2>{page}</h2>
              <p>Al Syed Business Suite</p>
            </div>
          </div>

          <div style={{
            display: "flex",
            alignItems: "center",
            gap: 14
          }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              {user.username} ({isAdmin ? "Admin" : "Staff"})
            </span>
            <Bell size={22} />
            <button
              onClick={handleLogout}
              title="Logout"
              aria-label="Logout"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 11px",
                border: "1px solid #cbd5e1",
                borderRadius: 8,
                background: "#fff",
                cursor: "pointer"
              }}
            >
              <LogOut size={17} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {page === "Inventory" ? (
          <Inventory />
        ) : page === "Sales & POS" ? (
          <Sales />
        ) : page === "Expenses" ? (
          <Expenses />
        ) : page === "Purchases" ? (
          <Purchases />
        ) : page === "Invoices" ? (
          <Invoices />
        ) : page === "Customers" ? (
          <Customers />
        ) : page === "Suppliers" ? (
          <Suppliers />
        ) : page === "Accounts" && isAdmin ? (
          <Accounts />
        ) : page === "Reports" && isAdmin ? (
          <Reports />
        ) : page === "Backup & Restore" && isAdmin ? (
          <Backup user={user} />
        ) : page === "User Management" && isAdmin ? (
          <UserManagement user={user} />
        ) : page === "Settings" && isAdmin ? (
          <SettingsPage />
        ) : page === "Dashboard" ? (
          <>
            <section className="welcome">
              <div>
                <span>BUSINESS OVERVIEW</span>
                <h1>Welcome Back!</h1>
                <p>Manage your business from one platform.</p>
              </div>
              <Store size={55} />
            </section>

            <h3 className="section-title">Business Summary</h3>

            <section className="stats">
              {stats.map(([label, value]) => (
                <div className="stat-card" key={label}>
                  <span>{label}</span>
                  <h2>{value}</h2>
                </div>
              ))}
            </section>

            <section className="panel" style={{ marginTop: 25 }}>
              <h3>Current Month vs Last Month</h3>

              <p>
                Current Month: {now.toLocaleString("en", {
                  month: "long",
                  year: "numeric"
                })}
              </p>

              <p>
                Last Month: {lastMonthDate.toLocaleString("en", {
                  month: "long",
                  year: "numeric"
                })}
              </p>

              <div style={{ marginTop: 20 }}>
                <h4>Sales Comparison</h4>

                <p>Current Month: {money(currentRevenue)}</p>
                <div style={{
                  height: 12,
                  background: "#e5e7eb",
                  borderRadius: 20,
                  overflow: "hidden"
                }}>
                  <div style={{
                    width: `${currentRevenue / comparisonMax * 100}%`,
                    height: "100%",
                    background: "#2563eb"
                  }} />
                </div>

                <p style={{ marginTop: 15 }}>
                  Last Month: {money(lastRevenue)}
                </p>
                <div style={{
                  height: 12,
                  background: "#e5e7eb",
                  borderRadius: 20,
                  overflow: "hidden"
                }}>
                  <div style={{
                    width: `${lastRevenue / comparisonMax * 100}%`,
                    height: "100%",
                    background: "#94a3b8"
                  }} />
                </div>
              </div>

              <div style={{ marginTop: 25 }}>
                <h4>Net Profit Comparison (After Expenses)</h4>

                <p>Current Month: {money(currentNetProfit)}</p>
                <div style={{
                  height: 12,
                  background: "#e5e7eb",
                  borderRadius: 20,
                  overflow: "hidden"
                }}>
                  <div style={{
                    width: `${Math.max(0, currentNetProfit) / comparisonMax * 100}%`,
                    height: "100%",
                    background: "#16a34a"
                  }} />
                </div>

                <p style={{ marginTop: 15 }}>
                  Last Month: {money(lastNetProfit)}
                </p>
                <div style={{
                  height: 12,
                  background: "#e5e7eb",
                  borderRadius: 20,
                  overflow: "hidden"
                }}>
                  <div style={{
                    width: `${Math.max(0, lastNetProfit) / comparisonMax * 100}%`,
                    height: "100%",
                    background: "#f59e0b"
                  }} />
                </div>
              </div>

              <div style={{
                marginTop: 25,
                padding: 16,
                borderRadius: 10,
                background: "#f1f5f9"
              }}>
                <h4>Monthly Net Profit Growth</h4>

                <h2 style={{
                  color: netDifference >= 0 ? "#15803d" : "#dc2626"
                }}>
                  {netDifference > 0 ? "+" : ""}
                  {money(netDifference)}
                </h2>

                <p>
                  {netGrowth === null
                    ? "Last month net profit unavailable for percentage comparison."
                    : `${netGrowth > 0 ? "+" : ""}${netGrowth.toFixed(1)}% compared with last month.`}
                </p>
              </div>
            </section>

            <section className="panel" style={{ marginTop: 25 }}>
              <h3>Quick Actions</h3>
              <div className="quick-actions">
                <button onClick={() => selectPage("Inventory")}>
                  <Package /> Manage Inventory
                </button>
                <button onClick={() => selectPage("Sales & POS")}>
                  <ShoppingCart /> New Sale
                </button>
                <button onClick={() => selectPage("Expenses")}>
                  <Wallet /> Add Expense
                </button>
                <button onClick={() => selectPage("Purchases")}>
                  <ShoppingBag /> New Purchase
                </button>
                <button onClick={() => selectPage("Customers")}>
                  <Users /> Customers
                </button>
                <button onClick={() => selectPage("Invoices")}>
                  <FileText /> Invoices
                </button>
              </div>
            </section>
          </>
        ) : (
          <section className="panel">
            <h3>{page}</h3>
            <p>You do not have permission to open this module.</p>
          </section>
        )}

        <footer>
          © {new Date().getFullYear()} Al Syed Group. All rights reserved.
        </footer>
      </main>
    </div>
  );
}
