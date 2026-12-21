
import React, { useEffect, useState } from "react";
import {
  LayoutDashboard, ShoppingCart, Package,
  Users, Truck, FileText, Wallet,
  Settings as SettingsIcon, TrendingUp, Bell, ShoppingBag,
  Menu, X, LogOut, Database, Store, RotateCcw, Monitor
} from "lucide-react";

import Login from "./Login.jsx";
import Inventory from "./Inventory.jsx";
import Sales from "./Sales.jsx";
import Expenses from "./Expenses.jsx";
import Invoices from "./Invoices.jsx";
import Returns from "./Returns.jsx";
import Purchases from "./Purchases.jsx";
import Customers from "./Customers.jsx";
import Vouchers from "./Vouchers.jsx";
import Suppliers from "./Suppliers.jsx";
import Accounts from "./Accounts.jsx";
import CashRegister from "./CashRegister.jsx";
import BranchManagement from "./BranchManagement.jsx";
import DeviceLicensing from "./DeviceLicensing.jsx";
import SubscriptionPayments from "./SubscriptionPayments.jsx";
import StockTransfers from "./StockTransfers.jsx";
import Reports from "./Reports.jsx";
import Backup from "./Backup.jsx";
import UserManagement from "./UserManagement.jsx";
import SettingsPage from "./Settings.jsx";
import { getBranchData } from "./storage.js";
import { restoreSession, signOut, getBusinessBranches, getCloudBranchProducts, getBusinessSubscription } from "./supabase.js";
import { isInRange } from "./reportDateUtils.js";
import { calculatePeriodSalesAndProfit } from "./periodSalesProfitUtils.js";
import { isBusinessSubscriptionExpired } from "./subscriptionAccessUtils.js";

const menu = [
  [LayoutDashboard, "Dashboard"],
  [ShoppingCart, "Sales & POS"],
  [Package, "Inventory"],
  [Wallet, "Expenses"],
  [ShoppingBag, "Purchases"],
  [Users, "Customers"],
  [FileText, "Vouchers & Coupons"],
  [Truck, "Suppliers"],
  [FileText, "Invoices"],
  [RotateCcw, "Sales Returns"],
  [Wallet, "Accounts"],
  [Wallet, "Cash Register"],
  [Store, "Branches"],
  [Monitor, "Device Licensing"],
  [Wallet, "Subscription & Payments"],
  [Truck, "Stock Transfers"],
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
  "Invoices",
  "Sales Returns"
];

const money = value =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK", {
    maximumFractionDigits: 2
  });

function getExpenseDate(expense) {
  if (!expense.date) return null;

  const parts = expense.date.split("-").map(Number);

  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return null;
  }

  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function sumExpenses(list) {
  return list.reduce(
    (sum, expense) => sum + Number(expense.amount || 0), 0
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [page, setPage] = useState("Dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [networkOnline, setNetworkOnline] = useState(() => navigator.onLine);
  const [branches, setBranches] = useState([]);
  const [businessSubscription, setBusinessSubscription] = useState(null);
  const [selectedBranchId, setSelectedBranchId] = useState(() => localStorage.getItem("alsyed_suite_selected_branch") || "");
  const [branchLoadError, setBranchLoadError] = useState("");
  const [cloudProductCount, setCloudProductCount] = useState(null);
  const [, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    restoreSession()
      .then(session => {
        if (active) setUser(session);
      })
      .catch(error => {
        console.error("Session restore failed:", error);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const handleOffline = () => setNetworkOnline(false);

    const handleOnline = async () => {
      setNetworkOnline(true);
      // Revalidate the cached session when connectivity returns.
      // navigator.onLine is only a hint; Supabase confirms actual access.
      try {
        const session = await restoreSession();
        if (active && session) setUser(session);
        if (active && !session) setUser(null);
      } catch (error) {
        console.warn("Connection restored, but session revalidation failed:", error);
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      active = false;
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setBusinessSubscription(null);
    if (!user || user.offline) return () => { active = false; };
    const refreshSubscription = async () => {
      if (!navigator.onLine) return;
      try {
        const subscription = await getBusinessSubscription();
        if (active) setBusinessSubscription(subscription);
      } catch (error) {
        console.warn("Business subscription status unavailable:", error);
      }
    };
    refreshSubscription();
    const intervalId = window.setInterval(refreshSubscription, 60_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [user]);

  useEffect(() => {
    let active = true;
    if (!user || user.offline) return () => { active = false; };
    getBusinessBranches()
      .then(rows => {
        if (!active) return;
        const activeBranches = (Array.isArray(rows) ? rows : []).filter(branch => branch.is_active);
        setBranches(activeBranches);
        setBranchLoadError("");
        const savedId = localStorage.getItem("alsyed_suite_selected_branch");
        const nextId = activeBranches.some(branch => branch.id === savedId)
          ? savedId
          : (activeBranches.find(branch => branch.is_default)?.id || activeBranches[0]?.id || "");
        setSelectedBranchId(nextId);
        if (nextId) localStorage.setItem("alsyed_suite_selected_branch", nextId);
      })
      .catch(error => { if (active) setBranchLoadError(error.message || "Branches load nahi ho sakin."); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    let active = true;
    if (!user || user.offline || !selectedBranchId) {
      setCloudProductCount(null);
      return () => { active = false; };
    }
    const loadProductCount = async () => {
      try {
        const rows = await getCloudBranchProducts(selectedBranchId);
        if (active) setCloudProductCount(rows.length);
      } catch (error) {
        if (active) setCloudProductCount(null);
      }
    };
    loadProductCount();
    window.addEventListener("inventoryUpdated", loadProductCount);
    window.addEventListener("salesUpdated", loadProductCount);
    window.addEventListener("purchaseUpdated", loadProductCount);
    return () => {
      active = false;
      window.removeEventListener("inventoryUpdated", loadProductCount);
      window.removeEventListener("salesUpdated", loadProductCount);
      window.removeEventListener("purchaseUpdated", loadProductCount);
    };
  }, [user, selectedBranchId]);

  function handleBranchChange(event) {
    const nextId = event.target.value;
    setSelectedBranchId(nextId);
    if (nextId) localStorage.setItem("alsyed_suite_selected_branch", nextId);
    else localStorage.removeItem("alsyed_suite_selected_branch");
  }

  const isAdmin = user?.role === "admin";
  const activationBlocked = user?.device_activation_status === "blocked";
  const subscriptionExpired = isBusinessSubscriptionExpired(businessSubscription);
  const accessRestricted = activationBlocked || subscriptionExpired;
  const activationPages = ["Subscription & Payments", "Device Licensing", "Backup & Restore"];

  const allowedMenu = accessRestricted
    ? (isAdmin ? menu.filter(([, name]) => activationPages.includes(name)) : [])
    : (isAdmin ? menu : menu.filter(([, name]) => staffPages.includes(name)));

  const selectPage = name => {
    if (accessRestricted && !activationPages.includes(name)) {
      setPage(isAdmin ? "Subscription & Payments" : "Dashboard");
      setMobileMenuOpen(false);
      return;
    }
    if (!isAdmin && !staffPages.includes(name)) {
      setPage("Dashboard");
      return;
    }

    setPage(name);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleLogout = async () => {
    await signOut();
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

  useEffect(() => {
    if (
      accessRestricted &&
      isAdmin &&
      !activationPages.includes(page)
    ) {
      setPage("Subscription & Payments");
    }
  }, [accessRestricted, isAdmin, page]);

  if (authLoading) {
    return (
      <div style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        fontSize: 18
      }}>
        Loading Al Syed Business Suite...
      </div>
    );
  }

  if (!user) {
    return <Login onLogin={setUser} />;
  }

  const branchIsDefault = branches.some(branch => branch.id === selectedBranchId && branch.is_default);
  const sales = getBranchData("sales", selectedBranchId, [], branchIsDefault);
  const expenses = getBranchData("expenses", selectedBranchId, [], branchIsDefault);
  const salesReturns = getBranchData("sales_returns", selectedBranchId, [], branchIsDefault);
  const salesExchanges = getBranchData("sales_exchanges", selectedBranchId, [], branchIsDefault);

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = todayStart;
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);

  const todayMetrics = calculatePeriodSalesAndProfit({ sales, returns: salesReturns, exchanges: salesExchanges, isInRange: record => isInRange(record, todayStart, todayEnd) });
  const currentMonthMetrics = calculatePeriodSalesAndProfit({ sales, returns: salesReturns, exchanges: salesExchanges, isInRange: record => isInRange(record, currentMonthStart, currentMonthEnd) });
  const lastMonthMetrics = calculatePeriodSalesAndProfit({ sales, returns: salesReturns, exchanges: salesExchanges, isInRange: record => isInRange(record, lastMonthDate, lastMonthEnd) });
  const allTimeMetrics = calculatePeriodSalesAndProfit({ sales, returns: salesReturns, exchanges: salesExchanges });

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

  const totalRevenue = allTimeMetrics.revenue;
  const todayRevenue = todayMetrics.revenue;
  const currentRevenue = currentMonthMetrics.revenue;
  const lastRevenue = lastMonthMetrics.revenue;

  const todayProfit = todayMetrics.profit;
  const currentProfit = currentMonthMetrics.profit;
  const lastProfit = lastMonthMetrics.profit;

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
    ["Total Products", cloudProductCount === null ? "—" : cloudProductCount]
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
          <img
            src={`${import.meta.env.BASE_URL}al-syed-icon.svg`}
            alt="Al Syed Group Logo"
            className="brand-logo"
          />

          <div className="brand-text">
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

          <div className="topbar-actions">
            {isAdmin && branches.length > 0 && (
              <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#475569" }}>
                <Store size={16} />
                <select aria-label="Select active branch" value={selectedBranchId} onChange={handleBranchChange} style={{ maxWidth: 170, padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" }}>
                  {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
            )}
            {branchLoadError && <span title={branchLoadError} style={{ color: "#b45309", fontSize: 11 }}>Branch list unavailable</span>}

            <span className="user-role">
              {user.email || "Account"} ({isAdmin ? "Admin" : "Staff"})
            </span>

            <Bell className="topbar-bell" size={22} />

            <button
              className="logout-button"
              onClick={handleLogout}
              title="Logout"
              aria-label="Logout"
            >
              <LogOut size={17} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <div role="status" style={{
          margin: "14px 20px 0",
          padding: "11px 15px",
          borderRadius: 10,
          background: "#fffbeb",
          border: "1px solid #fde68a",
          color: "#92400e",
          fontSize: 12,
          lineHeight: 1.5
        }}>
          <strong>Cloud status:</strong>{" "}
          Inventory products aur stock history Supabase ke saath sync hoti hai. POS sales, purchases, expenses, customers, suppliers aur vouchers abhi browser-local hain aur doosre mobile/computer par automatically sync nahi hote. Cloud migration complete hone tak regular Backup banate rahein.
        </div>

        {businessSubscription?.plan_code === "trial" && (
          <div role="status" style={{
            margin: "14px 20px 0",
            padding: "12px 15px",
            borderRadius: 10,
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            color: "#1e40af",
            fontSize: 13,
            lineHeight: 1.5
          }}>
            <strong>Al Syed 14-Day Free Trial:</strong>{" "}
            {new Date(businessSubscription.trial_ends_at).getTime() > Date.now()
              ? `Aapka trial ${new Date(businessSubscription.trial_ends_at).toLocaleDateString("en-PK")} ko khatam hoga.`
              : `Aapka trial ${new Date(businessSubscription.trial_ends_at).toLocaleDateString("en-PK")} ko khatam ho chuka hai.`}
            {" "}Subscription aur device licensing yahin se manage karein.
          </div>
        )}

        {accessRestricted && isAdmin && (
          <div role="alert" style={{ margin: "14px 20px 0", padding: "12px 15px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 13 }}>
            {subscriptionExpired ? (
              <>
                <strong>Subscription expired or inactive.</strong>{" "}
                Aap payment request submit kar sakte hain aur Backup & Restore se apna business data export kar sakte hain. Approval ke baad subscription dobara active ho jayegi.
              </>
            ) : (
              <>
                <strong>Device activation required.</strong>{" "}
                Aap payment submit kar sakte hain ya Device Licensing mein purana device deactivate kar sakte hain. Activation dobara check karne ke liye Device Licensing se Retry Activation dabayein.
              </>
            )}
          </div>
        )}

        {(!networkOnline || user?.offline) && (
          <div role="status" style={{
            margin: "14px 20px 0",
            padding: "12px 15px",
            borderRadius: 10,
            background: "#fff7ed",
            border: "1px solid #fed7aa",
            color: "#9a3412",
            fontSize: 13,
            lineHeight: 1.5
          }}>
            <strong>Offline / Cloud connection unavailable.</strong>{" "}
            Browser mein saved local data available hai. Supabase inventory aur cloud features internet ke baghair update nahi honge; connection wapas aane par login session recheck hoga.
          </div>
        )}

        {accessRestricted && !isAdmin ? (
          <section role="alert" style={{ margin: 20, padding: 20, borderRadius: 12, border: "1px solid #fca5a5", background: "#fef2f2", color: "#991b1b" }}>
            <h2>{subscriptionExpired ? "Business subscription expired" : "Device activation required"}</h2>
            <p>Please ask the business owner/admin to renew the subscription or free a device slot.</p>
            {activationBlocked && <p>{user?.device_activation_error || "Device activation could not be completed."}</p>}
          </section>
        ) : page === "Subscription & Payments" && isAdmin ? (
          <SubscriptionPayments />
        ) : page === "Device Licensing" && isAdmin ? (
          <DeviceLicensing onActivated={setUser} />
        ) : page === "Branches" && isAdmin ? (
          <BranchManagement />
        ) : page === "Stock Transfers" && isAdmin ? (
          <StockTransfers branches={branches} selectedBranchId={selectedBranchId} />
        ) : page === "Inventory" ? (
          <Inventory branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Sales & POS" ? (
          <Sales branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Expenses" ? (
          <Expenses branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Purchases" ? (
          <Purchases branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Invoices" ? (
          <Invoices branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Sales Returns" ? (
          <Returns branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Customers" ? (
          <Customers branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Vouchers & Coupons" && isAdmin ? (
          <Vouchers branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Suppliers" ? (
          <Suppliers branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Cash Register" ? (
          <CashRegister user={user} branchId={selectedBranchId} />
        ) : page === "Accounts" && isAdmin ? (
          <Accounts branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Reports" && isAdmin ? (
          <Reports branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Backup & Restore" && isAdmin ? (
          <Backup user={user} />
        ) : page === "User Management" && isAdmin ? (
          <UserManagement user={user} branches={branches} />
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
              <img
                src={`${import.meta.env.BASE_URL}al-syed-icon.svg`}
                alt="Al Syed"
                className="welcome-logo"
              />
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
                <div className="comparison-track">
                  <div
                    className="comparison-fill current-sales-fill"
                    style={{ width: `${currentRevenue / comparisonMax * 100}%` }}
                  />
                </div>

                <p style={{ marginTop: 15 }}>
                  Last Month: {money(lastRevenue)}
                </p>
                <div className="comparison-track">
                  <div
                    className="comparison-fill last-sales-fill"
                    style={{ width: `${lastRevenue / comparisonMax * 100}%` }}
                  />
                </div>
              </div>

              <div style={{ marginTop: 25 }}>
                <h4>Net Profit Comparison (After Expenses)</h4>

                <p>Current Month: {money(currentNetProfit)}</p>
                <div className="comparison-track">
                  <div
                    className="comparison-fill current-profit-fill"
                    style={{
                      width: `${Math.max(0, currentNetProfit) / comparisonMax * 100}%`
                    }}
                  />
                </div>

                <p style={{ marginTop: 15 }}>
                  Last Month: {money(lastNetProfit)}
                </p>
                <div className="comparison-track">
                  <div
                    className="comparison-fill last-profit-fill"
                    style={{
                      width: `${Math.max(0, lastNetProfit) / comparisonMax * 100}%`
                    }}
                  />
                </div>
              </div>

              <div className="growth-card">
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
