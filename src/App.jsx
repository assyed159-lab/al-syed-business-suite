
import React, { useEffect, useState } from "react";
import {
  LayoutDashboard, ShoppingCart, Package,
  Users, Truck, FileText, Wallet,
  Settings, TrendingUp, Store, Bell, ShoppingBag, Menu, X
} from "lucide-react";

import Inventory from "./Inventory";
import Sales from "./Sales";
import Expenses from "./Expenses";
import Purchases from "./Purchases";
import Invoices from "./Invoices";
import Customers from "./Customers";

const menu = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Sales & POS", icon: ShoppingCart },
  { name: "Inventory", icon: Package },
  { name: "Expenses", icon: Wallet },
  { name: "Purchases", icon: ShoppingBag },
  { name: "Customers", icon: Users },
  { name: "Suppliers", icon: Truck },
  { name: "Invoices", icon: FileText },
  { name: "Accounts", icon: Wallet },
  { name: "Reports", icon: TrendingUp },
  { name: "Settings", icon: Settings }
];

function App() {
  const [page, setPage] = useState("Dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const selectPage = (name) => {
    setPage(name);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  const renderPage = () => {
    switch (page) {
      case "Inventory":
        return <Inventory />;
      case "Sales & POS":
        return <Sales />;
      case "Expenses":
        return <Expenses />;
      case "Purchases":
        return <Purchases />;
      case "Invoices":
        return <Invoices />;
      case "Customers":
        return <Customers />;
      default:
        return <Dashboard onNavigate={selectPage} />;
    }
  };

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
            aria-label="Close menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <X size={21} />
          </button>
        </div>

        <div className="menu-label">MAIN MENU</div>

        <nav>
          {menu.map(({ name, icon: Icon }) => (
            <button
              key={name}
              className={`nav-item ${page === name ? "active" : ""}`}
              onClick={() => selectPage(name)}
            >
              <Icon size={19} />
              <span>{name}</span>
            </button>
          ))}
        </nav>

        <div style={{ marginTop: "auto", padding: "20px 10px 5px" }}>
          <small style={{ color: "#8795ab", fontSize: "10px" }}>
            POWERED BY AL SYED GROUP
          </small>
        </div>

      </aside>

      <main className="main">

        <header className="topbar">

          <div className="topbar-heading">

            <button
              className="mobile-menu-button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu size={22} />
            </button>

            <div>
              <h2>{page}</h2>
              <p>Al Syed Business Suite</p>
            </div>

          </div>

          <Bell size={21} />

        </header>

        {renderPage()}

        <footer>
          © {new Date().getFullYear()} Al Syed Group. All rights reserved.
        </footer>

      </main>

    </div>
  );
}

function Dashboard({ onNavigate }) {
  const products = JSON.parse(localStorage.getItem("alsyed_suite_products") || "[]");
  const sales = JSON.parse(localStorage.getItem("alsyed_suite_sales") || "[]");
  const expenses = JSON.parse(localStorage.getItem("alsyed_suite_expenses") || "[]");

  const today = new Date().toDateString();

  const todaySales = sales.filter((sale) => {
    const date = new Date(sale.createdAt || sale.date);
    return !isNaN(date) && date.toDateString() === today;
  });

  const todayRevenue = todaySales.reduce(
    (sum, sale) => sum + Number(sale.total || 0), 0
  );

  const todayExpenses = expenses.filter((expense) => {
    const date = new Date(expense.createdAt || expense.date);
    return !isNaN(date) && date.toDateString() === today;
  });

  const expenseTotal = todayExpenses.reduce(
    (sum, expense) => sum + Number(expense.amount || 0), 0
  );

  const lowStock = products.filter(
    (product) => Number(product.quantity || 0) <= Number(product.minimumStock || 0)
  );

  const quickActions = [
    { name: "New Sale", icon: ShoppingCart, page: "Sales & POS" },
    { name: "Add Product", icon: Package, page: "Inventory" },
    { name: "Add Customer", icon: Users, page: "Customers" },
    { name: "Add Expense", icon: Wallet, page: "Expenses" }
  ];

  return (
    <>
      <section className="welcome">
        <div>
          <span>WELCOME TO YOUR BUSINESS</span>
          <h1>Al Syed Business Suite</h1>
          <p>Manage your business with confidence.</p>
        </div>
        <Store size={55} />
      </section>

      <h3 className="section-title">Business Overview</h3>

      <section className="stats">

        <div className="stat-card">
          <span>Today's Sales</span>
          <h2>Rs. {todayRevenue.toLocaleString()}</h2>
          <small>{todaySales.length} sales today</small>
        </div>

        <div className="stat-card">
          <span>Total Products</span>
          <h2>{products.length}</h2>
          <small>Products in inventory</small>
        </div>

        <div className="stat-card">
          <span>Low Stock Items</span>
          <h2>{lowStock.length}</h2>
          <small>Items need attention</small>
        </div>

        <div className="stat-card">
          <span>Today's Expenses</span>
          <h2>Rs. {expenseTotal.toLocaleString()}</h2>
          <small>Expenses recorded today</small>
        </div>

      </section>

      <section className="panel">
        <h2>Quick Actions</h2>

        <div className="quick-actions">
          {quickActions.map(({ name, icon: Icon, page }) => (
            <button key={name} onClick={() => onNavigate(page)}>
              <Icon size={19} />
              {name}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Business Information</h2>
        <p><strong>Company:</strong> Al Syed Group</p>
        <p><strong>Software:</strong> Al Syed Business Suite</p>
        <p><strong>Inventory Items:</strong> {products.length}</p>
        <p><strong>Today's Transactions:</strong> {todaySales.length}</p>
      </section>
    </>
  );
}

export default App;
