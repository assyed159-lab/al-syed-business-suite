
import React, { useEffect, useState } from "react";
import {
  LayoutDashboard, ShoppingCart, Package,
  Users, Truck, FileText, Wallet,
  Settings, TrendingUp, Store, Bell, ShoppingBag, Menu, X
} from "lucide-react";

import Inventory from "./Inventory.jsx";
import Sales from "./Sales.jsx";
import Expenses from "./Expenses.jsx";
import Invoices from "./Invoices.jsx";
import Purchases from "./Purchases.jsx";
import Customers from "./Customers.jsx";
import { getData } from "./storage.js";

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
  [Settings, "Settings"]
];

const money = value =>
  "Rs. " + Number(value || 0).toLocaleString("en-PK", {
    maximumFractionDigits: 2
  });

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
  const [page, setPage] = useState("Dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [, setRefreshKey] = useState(0);

  const selectPage = name => {
    setPage(name);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
