
import React, { useState } from "react";
import {
  LayoutDashboard, ShoppingCart, Package,
  Users, Truck, FileText, Wallet,
  Settings, TrendingUp, Store, Bell
} from "lucide-react";

import Inventory from "./Inventory.jsx";
import Sales from "./Sales.jsx";
import { getData } from "./storage.js";

const menu = [
  [LayoutDashboard, "Dashboard"],
  [ShoppingCart, "Sales & POS"],
  [Package, "Inventory"],
  [Users, "Customers"],
  [Truck, "Suppliers"],
  [FileText, "Invoices"],
  [Wallet, "Accounts"],
  [TrendingUp, "Reports"],
  [Settings, "Settings"]
];

export default function App() {
  const [page, setPage] = useState("Dashboard");

  const sales = JSON.parse(
    localStorage.getItem("alsyed_suite_sales") || "[]"
  );

  const products = getData("products", []);

  const totalRevenue = sales.reduce(
    (sum, sale) => sum + Number(sale.total || 0), 0
  );

  const totalOrders = sales.length;

  const totalCustomers = new Set(
    sales.map(s => s.customer?.trim()).filter(Boolean)
  ).size;

  const stats = [
    ["Total Sales", `Rs. ${totalRevenue.toLocaleString()}`],
    ["Total Orders", totalOrders],
    ["Total Customers", totalCustomers],
    ["Total Products", products.length]
  ];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">AS</div>
          <div>
            <h2>AL SYED</h2>
            <small>BUSINESS SUITE</small>
          </div>
        </div>

        <p className="menu-label">MAIN MENU</p>

        {menu.map(([Icon, name]) => (
          <button
            key={name}
            className={`nav-item ${page === name ? "active" : ""}`}
            onClick={() => setPage(name)}
          >
            <Icon size={19} />
            <span>{name}</span>
          </button>
        ))}
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h2>{page}</h2>
            <p>Al Syed Business Suite</p>
          </div>
          <Bell size={22} />
        </header>

        {page === "Inventory" ? (
          <Inventory />
        ) : page === "Sales & POS" ? (
          <Sales />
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
              <h3>Quick Actions</h3>
              <div className="quick-actions">
                <button onClick={() => setPage("Inventory")}>
                  <Package /> Manage Inventory
                </button>
                <button onClick={() => setPage("Sales & POS")}>
                  <ShoppingCart /> New Sale
                </button>
                <button onClick={() => setPage("Customers")}>
                  <Users /> Customers
                </button>
                <button onClick={() => setPage("Invoices")}>
                  <FileText /> Invoices
                </button>
              </div>
            </section>
          </>
        ) : (
          <section className="panel">
            <h3>{page}</h3>
            <p>This module is coming in the next development stage.</p>
          </section>
        )}

        <footer>
          © 2026 Al Syed Group. All rights reserved.
        </footer>
      </main>
    </div>
  );
}
