
import React, { useEffect, useState } from "react";
import PageErrorBoundary from "./PageErrorBoundary.jsx";
import {
  LayoutDashboard, ShoppingCart, Package,
  Users, Truck, FileText, ReceiptText, Wallet,
  Settings as SettingsIcon, TrendingUp, Bell, ShoppingBag,
  Menu, X, LogOut, Database, Store, RotateCcw, Mail, Sparkles, ShieldCheck
} from "lucide-react";

import Login from "./Login.jsx";
import ContactUs from "./ContactUs.jsx";
import BusinessAgent from "./BusinessAgent.jsx";
import SupportInbox from "./SupportInbox.jsx";
import PlatformAdmin from "./PlatformAdmin.jsx";
import MessageCenter, { publishAppMessage, readAppMessages } from "./MessageCenter.jsx";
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
import StockTransfers from "./StockTransfers.jsx";
import Reports from "./Reports.jsx";
import Backup from "./Backup.jsx";
import UserManagement from "./UserManagement.jsx";
import SettingsPage from "./Settings.jsx";
import { getBranchData } from "./storage.js";
import { restoreSession, signOut, getBusinessBranches, getCloudBranchProducts, getCloudBranchSales, getCloudBranchSalesReturns, getCloudBranchSalesExchanges, getCloudBranchExpenses, getCloudBranchCustomers, getCloudSessionContext, getAvailableBusinessMemberships, switchActiveBusiness, getCurrentBranchPermissions } from "./supabase.js";
import { isInRange } from "./reportDateUtils.js";
import { clearOfflineUserCache } from "./offlinePosStorage.js";
import { calculatePeriodSalesAndProfit, prepareCloudDashboardRecords } from "./periodSalesProfitUtils.js";

const menu = [
  [LayoutDashboard, "Dashboard"],
  [ShoppingCart, "Sales & POS"],
  [Package, "Inventory"],
  [Wallet, "Expenses"],
  [ShoppingBag, "Purchases"],
  [Users, "Customers"],
  [FileText, "Vouchers & Coupons"],
  [Truck, "Suppliers"],
  [ReceiptText, "Invoices"],
  [RotateCcw, "Sales Returns"],
  [Wallet, "Accounts"],
  [Wallet, "Cash Register"],
  [Store, "Branches"],
  [Truck, "Stock Transfers"],
  [TrendingUp, "Reports"],
  [Database, "Backup & Restore"],
  [Users, "User Management"],
  [SettingsIcon, "Settings"],
  [Mail, "Contact Us"],
  [Mail, "Messages"],
  [Sparkles, "AI Agent"]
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
  "Sales Returns",
  "Cash Register",
  "Contact Us",
  "Messages",
  "AI Agent"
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

// Mobile workspace uses document scrolling; desktop keeps its .main scroller.
function scrollWorkspaceToTop() {
  if (window.matchMedia("(max-width: 650px)").matches) {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    return;
  }
  document.querySelector(".main")?.scrollTo({ top: 0, behavior: "smooth" });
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
  const [viewMode, setViewMode] = useState("workspace");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [networkOnline, setNetworkOnline] = useState(() => navigator.onLine);
  const [branches, setBranches] = useState([]);
  const [businessOptions, setBusinessOptions] = useState([]);
  const [businessSwitchError, setBusinessSwitchError] = useState("");
  const [businessSwitching, setBusinessSwitching] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState(() => localStorage.getItem("alsyed_suite_selected_branch") || "");
  const [branchLoadError, setBranchLoadError] = useState("");
  const [branchPermissionsState, setBranchPermissionsState] = useState({ contextKey: "", permissions: {} });
  const [cloudProductCount, setCloudProductCount] = useState(null);
  const [cloudCustomerCount, setCloudCustomerCount] = useState(null);
  const [cloudDashboardData, setCloudDashboardData] = useState(null);
  const [cloudDashboardStatus, setCloudDashboardStatus] = useState("loading");
  const [cloudDashboardError, setCloudDashboardError] = useState("");
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);
  const [messageUnreadCount, setMessageUnreadCount] = useState(0);

  const messageScope = { userId: user?.user?.id || user?.id || "local", businessId: user?.business_id || "default" };

  // Restore the workspace to its first screen after authentication/session changes.
  useEffect(() => {
    if (!authLoading && user) scrollWorkspaceToTop();
  }, [authLoading, user]);

  useEffect(() => {
    const refreshCount = () => setMessageUnreadCount(readAppMessages(messageScope).filter(item => !item.readAt).length);
    refreshCount();
    window.addEventListener("messageCenterUpdated", refreshCount);
    window.addEventListener("storage", refreshCount);
    return () => { window.removeEventListener("messageCenterUpdated", refreshCount); window.removeEventListener("storage", refreshCount); };
  }, [user?.user?.id, user?.id, user?.business_id]);

  useEffect(() => {
    const nativeAlert = window.alert.bind(window);
    const wrappedAlert = message => {
      publishAppMessage(String(message || ""), { scope: messageScope, source: page });
      nativeAlert(message);
    };
    window.alert = wrappedAlert;
    const handleAppMessage = event => {
      const detail = event?.detail || {};
      publishAppMessage(detail.message, { ...detail, scope: messageScope, source: detail.source || page });
    };
    window.addEventListener("appMessage", handleAppMessage);
    return () => {
      if (window.alert === wrappedAlert) window.alert = nativeAlert;
      window.removeEventListener("appMessage", handleAppMessage);
    };
  }, [user?.user?.id, user?.id, user?.business_id, page]);

  useEffect(() => {
    if (!networkOnline || user?.offline) publishAppMessage("Internet ya cloud connection unavailable hai. Cloud operations internet wapas aane tak kaam nahi karengi.", { scope: messageScope, source: "Connection", type: "warning", id: "connection-offline" });
  }, [networkOnline, user?.offline, user?.business_id]);

  useEffect(() => {
    if (cloudDashboardStatus === "error" && cloudDashboardError) publishAppMessage(cloudDashboardError, { scope: messageScope, source: "Dashboard", type: "error", id: "dashboard-cloud-error" });
  }, [cloudDashboardStatus, cloudDashboardError, user?.business_id]);

  const branchPermissionContextKey = `${user?.user?.id || user?.id || ""}:${selectedBranchId}`;
  const branchPermissions = branchPermissionsState.contextKey === branchPermissionContextKey
    ? branchPermissionsState.permissions
    : {};

  useEffect(() => {
    let active = true;
    if (!user || user.role === "admin" || user.offline || !selectedBranchId) {
      setBranchPermissionsState({ contextKey: branchPermissionContextKey, permissions: {} });
      return () => { active = false; };
    }
    setBranchPermissionsState({ contextKey: branchPermissionContextKey, permissions: {} });
    getCurrentBranchPermissions(selectedBranchId)
      .then(permissions => {
        if (active) setBranchPermissionsState({ contextKey: branchPermissionContextKey, permissions: permissions || {} });
      })
      .catch(error => {
        console.error("Branch permissions load failed:", error);
        if (active) setBranchPermissionsState({ contextKey: branchPermissionContextKey, permissions: {} });
      });
    return () => { active = false; };
  }, [user, selectedBranchId, branchPermissionContextKey]);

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
    const handleExpiredSession = () => {
      setUser(null);
      setPage("Dashboard");
      setViewMode("workspace");
      setMobileMenuOpen(false);
    };
    window.addEventListener("authSessionExpired", handleExpiredSession);
    return () => window.removeEventListener("authSessionExpired", handleExpiredSession);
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
    if (!user || user.offline) {
      setBusinessOptions([]);
      return () => { active = false; };
    }
    const loadBusinessOptions = async () => {
      try {
        const rows = await getAvailableBusinessMemberships();
        if (active) setBusinessOptions(Array.isArray(rows) ? rows : []);
      } catch {
        if (active) setBusinessOptions([]);
      }
    };
    const refreshBusinessOptions = () => loadBusinessOptions();
    loadBusinessOptions();
    window.addEventListener("businessContextChanged", refreshBusinessOptions);
    return () => {
      active = false;
      window.removeEventListener("businessContextChanged", refreshBusinessOptions);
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
    const offlineDashboard = !networkOnline || Boolean(user?.offline);
    if (page !== "Dashboard") return () => { active = false; };
    if (!user || offlineDashboard) {
      setCloudDashboardData(null);
      setCloudDashboardStatus("offline");
      setCloudDashboardError("");
      return () => { active = false; };
    }
    if (!selectedBranchId) {
      setCloudDashboardData(null);
      setCloudDashboardStatus("error");
      setCloudDashboardError("Dashboard ke liye active branch available nahi.");
      return () => { active = false; };
    }
    setCloudDashboardStatus("loading");
    setCloudDashboardError("");
    Promise.all([
      getCloudBranchSales(selectedBranchId),
      getCloudBranchSalesReturns(selectedBranchId),
      getCloudBranchSalesExchanges(selectedBranchId),
      getCloudBranchExpenses(selectedBranchId)
    ]).then(([cloudSales, cloudReturns, cloudExchanges, cloudExpenses]) => {
      if (!active) return;
      const normalized = prepareCloudDashboardRecords({ sales: cloudSales, returns: cloudReturns, exchanges: cloudExchanges });
      setCloudDashboardData({ ...normalized, expenses: Array.isArray(cloudExpenses) ? cloudExpenses : [] });
      setCloudDashboardStatus("ready");
    }).catch(error => {
      if (!active) return;
      setCloudDashboardData(null);
      setCloudDashboardStatus("error");
      setCloudDashboardError(error?.message || "Cloud dashboard data load nahi ho saka.");
    });
    return () => { active = false; };
  }, [user, page, networkOnline, selectedBranchId, dashboardRefreshKey]);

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

  async function handleBusinessChange(event) {
    const nextBusinessId = event.target.value;
    if (!nextBusinessId || nextBusinessId === user?.business_id) return;
    setBusinessSwitching(true);
    setBusinessSwitchError("");
    try {
      const nextSession = await switchActiveBusiness(nextBusinessId);
      setUser(nextSession);
      setBranches([]);
      setSelectedBranchId("");
      setBranchLoadError("");
      setPage("Dashboard");
      setViewMode("workspace");
      setCloudDashboardData(null);
      setCloudDashboardStatus("loading");
      setCloudDashboardError("");
      setCloudProductCount(null);
      setCloudCustomerCount(null);
      setDashboardRefreshKey(value => value + 1);
    } catch (error) {
      setBusinessSwitchError(error.message || "Business switch nahi ho saka.");
    } finally {
      setBusinessSwitching(false);
    }
  }

  function handleBranchChange(event) {
    const nextId = event.target.value;
    if (nextId !== selectedBranchId) {
      // Do not display the previous branch's dashboard totals while the next branch loads.
      setCloudDashboardData(null);
      setCloudDashboardStatus("loading");
      setCloudDashboardError("");
      setCloudProductCount(null);
      setCloudCustomerCount(null);
    }
    setSelectedBranchId(nextId);
    if (nextId) localStorage.setItem("alsyed_suite_selected_branch", nextId);
    else localStorage.removeItem("alsyed_suite_selected_branch");
  }

  const isAdmin = user?.role === "admin";
  const isPlatformAdmin = user?.platform_admin === true;
  const canViewReports = isAdmin || branchPermissions.reports?.view === true;
  const canExportReports = isAdmin || branchPermissions.reports?.export === true;
  const canCreateInventoryProducts = isAdmin || branchPermissions.inventory?.create === true;
  const canEditInventoryProducts = isAdmin || branchPermissions.inventory?.edit === true;
  const canAdjustInventoryStock = isAdmin || branchPermissions.inventory?.adjust_stock === true;
  const canDeleteInventoryProducts = isAdmin || branchPermissions.inventory?.delete === true;
  const canCreateExpense = isAdmin || branchPermissions.expenses?.create === true;
  const canDiscountSales = isAdmin || branchPermissions.sales?.discount === true;
  const canCreatePurchase = isAdmin || branchPermissions.purchases?.create === true;
  const canCreateSupplierPayment = isAdmin || branchPermissions.supplier_payments?.create === true;
  const canCreateCustomerPayment = isAdmin || branchPermissions.customer_payments?.create === true;
  const canViewCustomerFinancials = isAdmin || branchPermissions.customers?.view_financials === true;
  const canIssueStoreCredit = isAdmin || branchPermissions.customers?.issue_store_credit === true;
  const canRedeemStoreCredit = isAdmin || branchPermissions.customers?.redeem_store_credit === true;
  const canCreateSalesReturn = isAdmin || branchPermissions.sales?.create_return === true;
  const canConfirmSalesRefundPayout = isAdmin || branchPermissions.sales?.confirm_refund_payout === true;
  const canCreateSalesExchange = isAdmin || branchPermissions.sales?.create_exchange === true;

  const allowedMenu = isAdmin
    ? menu
    : menu.filter(([, name]) => staffPages.includes(name) || (name === "Reports" && canViewReports));
  const visibleMenu = isPlatformAdmin
    ? [...allowedMenu, [ShieldCheck, "Platform Admin"], [Mail, "Support Inbox"]]
    : allowedMenu;
  const navigationMenu = viewMode === "pos"
    ? visibleMenu.filter(([, name]) => name === "Sales & POS")
    : visibleMenu.filter(([, name]) => name !== "Sales & POS");

  const switchToPos = () => {
    if (!isAdmin && !staffPages.includes("Sales & POS")) return;
    setViewMode("pos");
    setPage("Sales & POS");
    setMobileMenuOpen(false);
    scrollWorkspaceToTop();
  };

  const switchToWorkspace = () => {
    setViewMode("workspace");
    setPage("Dashboard");
    setMobileMenuOpen(false);
    scrollWorkspaceToTop();
  };

  const selectPage = name => {
    if (!isAdmin && !(isPlatformAdmin && ["Platform Admin", "Support Inbox"].includes(name)) && !staffPages.includes(name) && !(name === "Reports" && canViewReports)) {
      setPage("Dashboard");
      return;
    }

    setPage(name);
    setViewMode(name === "Sales & POS" ? "pos" : "workspace");
    setMobileMenuOpen(false);
    scrollWorkspaceToTop();
  };

  const handleLogout = async () => {
    const session = getCloudSessionContext();
    if (session.businessId && session.userId) {
      try {
        // Remove this account's cached branch snapshots and already-confirmed
        // outbox rows. The cleanup helper deliberately preserves every
        // non-synced sale, including future/unknown statuses, for recovery.
        await clearOfflineUserCache({
          businessId: session.businessId,
          userId: session.userId
        });
      } catch (error) {
        // Do not block sign-out or risk losing pending sales when local
        // IndexedDB cleanup is unavailable or temporarily blocked.
        console.warn("Offline cache cleanup could not finish before logout:", error);
      }
    }
    await signOut();
    setUser(null);
    setPage("Dashboard");
    setViewMode("workspace");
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
    const refreshDashboard = () => setDashboardRefreshKey(value => value + 1);
    const events = ["salesUpdated", "purchaseUpdated", "expensesUpdated", "returnsUpdated", "cashLedgerUpdated"];
    events.forEach(eventName => window.addEventListener(eventName, refreshDashboard));
    return () => events.forEach(eventName => window.removeEventListener(eventName, refreshDashboard));
  }, []);

  useEffect(() => {
    let active = true;
    if (!user || user.offline || !selectedBranchId || !networkOnline || page !== "Dashboard") {
      setCloudCustomerCount(null);
      return () => { active = false; };
    }
    const loadCustomerCount = async () => {
      try {
        const customers = await getCloudBranchCustomers(selectedBranchId);
        if (active) setCloudCustomerCount(Array.isArray(customers) ? customers.length : 0);
      } catch (error) {
        console.warn("Dashboard customer count could not be loaded.", error);
        if (active) setCloudCustomerCount(null);
      }
    };
    loadCustomerCount();
    return () => { active = false; };
  }, [user, selectedBranchId, networkOnline, dashboardRefreshKey, page]);

  if (authLoading) {
    return (
      <main className="as-loading-screen" role="status" aria-live="polite" aria-label="Loading Al Syed Business Suite">
        <div className="as-loading-orbit" aria-hidden="true" />
        <img
          className="as-loading-logo"
          src={`${import.meta.env.BASE_URL}al-syed-icon.svg`}
          alt=""
        />
        <p className="as-loading-title">AL SYED</p>
        <p className="as-loading-subtitle">BUSINESS SUITE</p>
        <span className="as-loading-caption">Preparing your workspace...</span>
      </main>
    );
  }

  if (!user) {
    return <Login onLogin={setUser} />;
  }

  const branchIsDefault = branches.some(branch => branch.id === selectedBranchId && branch.is_default);
  const localSales = getBranchData("sales", selectedBranchId, [], branchIsDefault);
  const localExpenses = getBranchData("expenses", selectedBranchId, [], branchIsDefault);
  const localSalesReturns = getBranchData("sales_returns", selectedBranchId, [], branchIsDefault);
  const localSalesExchanges = getBranchData("sales_exchanges", selectedBranchId, [], branchIsDefault);
  const useLocalDashboard = !networkOnline || Boolean(user?.offline);
  const dashboardDataReady = useLocalDashboard || cloudDashboardStatus === "ready";
  const sales = useLocalDashboard ? localSales : (cloudDashboardData?.sales || []);
  const expenses = useLocalDashboard ? localExpenses : (cloudDashboardData?.expenses || []);
  const salesReturns = useLocalDashboard ? localSalesReturns : (cloudDashboardData?.returns || []);
  const salesExchanges = useLocalDashboard ? localSalesExchanges : (cloudDashboardData?.exchanges || []);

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

  const localCustomerCount = new Set(
    sales.map(s => s.customer?.trim()).filter(Boolean)
  ).size;
  // Online dashboard counts actual branch customer records, including customers
  // who have not made a sale yet. Offline fallback can only count sale history.
  const totalCustomers = useLocalDashboard
    ? localCustomerCount
    : (cloudCustomerCount === null ? "—" : cloudCustomerCount);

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
    <div className={`app ${viewMode === "pos" ? "app-pos-mode" : "app-workspace-mode"}`} >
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

        {navigationMenu.map(([Icon, name]) => (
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
            <button
              type="button"
              className="view-switcher"
              onClick={viewMode === "pos" ? switchToWorkspace : switchToPos}
              aria-label={viewMode === "pos" ? "Switch to other business features" : "Switch to point of sale"}
            >
              {viewMode === "pos" ? "Other Features" : "Switch to POS"}
            </button>
          </div>

          <div className="topbar-actions">
            {businessOptions.length > 1 && (
              <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#475569" }}>
                <Store size={16} />
                <select
                  aria-label="Select active business"
                  value={user?.business_id || ""}
                  onChange={handleBusinessChange}
                  disabled={businessSwitching}
                  style={{ maxWidth: 190, padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" }}
                >
                  {businessOptions.map(option => (
                    <option key={option.business_id} value={option.business_id}>{option.business_name || "Business"}</option>
                  ))}
                </select>
              </label>
            )}
            {isAdmin && branches.length > 0 && (
              <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#475569" }}>
                <Store size={16} />
                <select aria-label="Select active branch" value={selectedBranchId} onChange={handleBranchChange} style={{ maxWidth: 170, padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff" }}>
                  {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
            )}
            {businessSwitchError && <span role="status" title={businessSwitchError} style={{ color: "#b45309", fontSize: 11 }}>{businessSwitchError}</span>}
            {branchLoadError && <span title={branchLoadError} style={{ color: "#b45309", fontSize: 11 }}>Branch list unavailable</span>}

            <span className="user-role">
              {user.email || "Account"} ({isAdmin ? "Admin" : "Staff"})
            </span>

            <button type="button" className="topbar-bell message-bell-button" onClick={() => selectPage("Messages")} aria-label={`Messages Center, ${messageUnreadCount} unread`} title="Messages Center">
              <Bell size={22} />
              {messageUnreadCount > 0 && <span className="message-bell-count">{messageUnreadCount > 99 ? "99+" : messageUnreadCount}</span>}
            </button>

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

        <PageErrorBoundary key={page} pageName={page}>
        {page === "Messages" ? (
          <MessageCenter user={user} businessId={user?.business_id} online={networkOnline && !user?.offline} />
        ) : page === "Branches" && isAdmin ? (
          <BranchManagement />
        ) : page === "Stock Transfers" && isAdmin ? (
          <StockTransfers key={branchPermissionContextKey} branches={branches} selectedBranchId={selectedBranchId} />
        ) : page === "Inventory" ? (
          <Inventory key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} canCreateProducts={canCreateInventoryProducts} canEditProducts={canEditInventoryProducts} canAdjustStock={canAdjustInventoryStock} canDeleteProducts={canDeleteInventoryProducts} canManageCategories={isAdmin} />
        ) : page === "Sales & POS" ? (
          <Sales key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} canDiscount={canDiscountSales} />
        ) : page === "Expenses" ? (
          <Expenses key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} canCreate={canCreateExpense} />
        ) : page === "Purchases" ? (
          <Purchases key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} canCreatePurchase={canCreatePurchase} canCreateSupplierPayment={canCreateSupplierPayment} />
        ) : page === "Invoices" ? (
          <Invoices key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Sales Returns" ? (
          <Returns key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} canCreateReturn={canCreateSalesReturn} canConfirmRefundPayout={canConfirmSalesRefundPayout} canCreateExchange={canCreateSalesExchange} />
        ) : page === "Customers" ? (
          <Customers key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} canCreatePayment={canCreateCustomerPayment} canViewFinancials={canViewCustomerFinancials} canIssueStoreCredit={canIssueStoreCredit} canRedeemStoreCredit={canRedeemStoreCredit} />
        ) : page === "Vouchers & Coupons" && isAdmin ? (
          <Vouchers key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Suppliers" ? (
          <Suppliers key={branchPermissionContextKey} branchId={selectedBranchId} canCreatePayment={canCreateSupplierPayment} />
        ) : page === "Cash Register" ? (
          <CashRegister key={branchPermissionContextKey} user={user} branchId={selectedBranchId} />
        ) : page === "Accounts" && isAdmin ? (
          <Accounts key={branchPermissionContextKey} user={user} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} />
        ) : page === "Reports" && canViewReports ? (
          <Reports key={branchPermissionContextKey} branchId={selectedBranchId} branchIsDefault={branches.some(branch => branch.id === selectedBranchId && branch.is_default)} canExport={canExportReports} />
        ) : page === "Backup & Restore" && isAdmin ? (
          <Backup user={user} />
        ) : page === "User Management" && isAdmin ? (
          <UserManagement key={branchPermissionContextKey} user={user} branches={branches} selectedBranchId={selectedBranchId} />
        ) : page === "Settings" && isAdmin ? (
          <SettingsPage />
        ) : page === "Contact Us" ? (
          <ContactUs authenticated={Boolean(user && !user.offline)} />
        ) : page === "Platform Admin" && isPlatformAdmin ? (
          <PlatformAdmin online={networkOnline && !user?.offline} />
        ) : page === "Support Inbox" && isPlatformAdmin ? (
          <SupportInbox />
        ) : page === "AI Agent" ? (
          <BusinessAgent
            key={branchPermissionContextKey}
            user={user}
            branchId={selectedBranchId}
            online={networkOnline && !user?.offline}
            context={{
              branchName: branches.find(branch => branch.id === selectedBranchId)?.name || "",
              todaySales: todayRevenue,
              todayProfit,
              todayExpenses: todayExpenseTotal,
              productCount: cloudProductCount ?? 0,
              customerCount: typeof totalCustomers === "number" ? totalCustomers : 0,
              orderCount: sales.filter(sale => isInRange(sale, todayStart, todayEnd)).length
            }}
          />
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

            {!dashboardDataReady ? (
              <section className="panel" role="status" style={{ marginTop: 18 }}>
                <h3>{cloudDashboardStatus === "loading" ? "Dashboard data loading..." : "Dashboard data unavailable"}</h3>
                <p>{cloudDashboardStatus === "loading" ? "Selected branch ki sales, returns, exchanges aur expenses Supabase se load ho rahe hain." : cloudDashboardError}</p>
                {cloudDashboardStatus === "error" && (
                  <button type="button" onClick={() => setDashboardRefreshKey(value => value + 1)}>Retry Dashboard</button>
                )}
              </section>
            ) : (
              <>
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
                    style={{ width: `${Math.min(100, Math.max(0, currentRevenue / comparisonMax * 100))}%`, background: "linear-gradient(90deg, #b18a45, #dfc17f)" }}
                  />
                </div>

                <p style={{ marginTop: 15 }}>
                  Last Month: {money(lastRevenue)}
                </p>
                <div className="comparison-track">
                  <div
                    className="comparison-fill last-sales-fill"
                    style={{ width: `${Math.min(100, Math.max(0, lastRevenue / comparisonMax * 100))}%`, background: "linear-gradient(90deg, #344966, #71849f)" }}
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
                      width: `${Math.min(100, Math.max(0, currentNetProfit / comparisonMax * 100))}%`,
                      background: "linear-gradient(90deg, #15966b, #62c59c)"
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
                      width: `${Math.min(100, Math.max(0, lastNetProfit / comparisonMax * 100))}%`,
                      background: "linear-gradient(90deg, #d64b55, #ed9298)"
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

              </>
            )}

            <section className="panel" style={{ marginTop: 25 }}>
              <h3>Quick Actions</h3>

              <div className="quick-actions" aria-label="Dashboard quick actions">
                <button type="button" onClick={() => selectPage("Inventory")}>
                  <Package aria-hidden="true" />
                  <span className="quick-action-label">Manage Inventory</span>
                </button>

                <button type="button" onClick={() => selectPage("Sales & POS")}>
                  <ShoppingCart aria-hidden="true" />
                  <span className="quick-action-label">New Sale</span>
                </button>

                <button type="button" onClick={() => selectPage("Expenses")}>
                  <Wallet aria-hidden="true" />
                  <span className="quick-action-label">Add Expense</span>
                </button>

                <button type="button" onClick={() => selectPage("Purchases")}>
                  <ShoppingBag aria-hidden="true" />
                  <span className="quick-action-label">New Purchase</span>
                </button>

                <button type="button" onClick={() => selectPage("Customers")}>
                  <Users aria-hidden="true" />
                  <span className="quick-action-label">Customers</span>
                </button>

                <button type="button" onClick={() => selectPage("Invoices")}>
                  <FileText aria-hidden="true" />
                  <span className="quick-action-label">Invoices</span>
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
        </PageErrorBoundary>

        <footer>
          © {new Date().getFullYear()} Al Syed Group. All rights reserved.
        </footer>
      </main>
    </div>
  );
}
