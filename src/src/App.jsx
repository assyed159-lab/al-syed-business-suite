
import React, { useState } from "react";
import {
  LayoutDashboard, ShoppingCart, Package,
  Users, Truck, FileText, Wallet,
  Settings, Bell, Search, TrendingUp,
  Store, ShoppingBag
} from "lucide-react";

import Purchases from "./Purchases.jsx";

const menu = [
  [LayoutDashboard, "Dashboard"],
  [ShoppingCart, "Sales & POS"],
  [Package, "Inventory"],
  [ShoppingBag, "Purchases"],
  [Users, "Customers"],
  [Truck, "Suppliers"],
  [FileText, "Invoices"],
  [Wallet, "Accounts"],
  [TrendingUp, "Reports"],
  [Settings, "Settings"]
];

export default function App() {
  const [page, setPage] = useState("Dashboard");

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
            className={`nav-item ${page === name ? "active" : ""}`}
            key={name}
            onClick={() => setPage(name)}
          >
            <Icon size={19} />
            <span>{name}</span>
          </button>
        ))}

        <div className="sidebar-footer">
          <strong>Al Syed Group</strong>
          <small>Business Management</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h2>{page}</h2>
            <p>Welcome to Al Syed Business Suite</p>
          </div>

          <div className="top-actions">
            <button className="icon-btn"><Search /></button>
            <button className="icon-btn"><Bell /></button>
            <div className="avatar">AS</div>
          </div>
        </header>

        {page === "Purchases" ? (
          <Purchases />
        ) : page === "Dashboard" ? (
          <>
            <section className="welcome">
              <div>
                <span>BUSINESS OVERVIEW</span>
                <h1>Welcome Back!</h1>
                <p>Manage your entire business from one platform.</p>
              </div>
              <Store size={55} />
            </section>

            <h3 className="section-title">Business Summary</h3>

            <section className="stats">
              {[
                ["Total Sales", "Rs. 0", "Today"],
                ["Total Orders", "0", "All orders"],
                ["Total Customers", "0", "Registered"],
                ["Total Products", "0", "In inventory"]
              ].map(([label, value, note]) => (
                <div className="stat-card" key={label}>
                  <span>{label}</span>
                  <h2>{value}</h2>
                  <small>{note}</small>
                </div>
              ))}
            </section>

            <section className="content-grid">
              <div className="panel">
                <h3>Quick Actions</h3>
                <div className="quick-actions">
                  <button onClick={() => setPage("Sales & POS")}>
                    <ShoppingCart /> New Sale
                  </button>
                  <button onClick={() => setPage("Inventory")}>
                    <Package /> Add Product
                  </button>
                  <button onClick={() => setPage("Customers")}>
                    <Users /> Add Customer
                  </button>
                  <button onClick={() => setPage("Invoices")}>
                    <FileText /> Create Invoice
                  </button>
                  <button onClick={() => setPage("Purchases")}>
                    <ShoppingBag /> New Purchase
                  </button>
                </div>
              </div>

              <div className="panel">
                <h3>System Information</h3>
                <p className="system-name">Al Syed Business Suite</p>
                <p>Version 1.0.0</p>
                <p>Powered by Al Syed Group</p>
                <span className="status">System Initialized</span>
              </div>
            </section>
          </>
        ) : (
          <section className="panel" style={{ padding: 24 }}>
            <h2>{page}</h2>
            <p>This module will be connected in a future update.</p>
          </section>
        )}

        <footer>
          © 2026 Al Syed Group. All rights reserved.
        </footer>
      </main>
    </div>
  );
}
