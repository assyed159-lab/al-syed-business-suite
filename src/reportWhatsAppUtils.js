function amount(value) {
  return "Rs. " + Number(value || 0).toLocaleString("en-PK", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
}

export function getStockAlertSnapshot(products = []) {
  const rows = Array.isArray(products) ? products : [];
  const outOfStock = rows.filter(product => Number(product.quantity || 0) <= 0);
  const lowStock = rows.filter(product => {
    const quantity = Number(product.quantity || 0);
    const minimum = Number(product.minimum_stock ?? product.minimumStock ?? 5);
    return quantity > 0 && quantity <= minimum;
  });
  return {
    outOfStockCount: outOfStock.length,
    lowStockCount: lowStock.length,
    stockAlerts: [...outOfStock, ...lowStock]
      .slice(0, 8)
      .map(product => ({
        name: String(product.name || product.code || "Unnamed product"),
        quantity: Number(product.quantity || 0),
        minimum: Number(product.minimum_stock ?? product.minimumStock ?? 5)
      }))
  };
}

export function buildWhatsAppBusinessReportMessage({
  businessName = "Al Syed Business",
  periodLabel = "Today",
  generatedAt = new Date(),
  metrics = {},
  cashLedgerStatus = "unavailable"
}) {
  const lines = [
    "AL SYED BUSINESS SUITE",
    businessName,
    "BUSINESS REPORT — " + periodLabel,
    "Generated: " + new Date(generatedAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" }),
    "",
    "FINANCIAL SUMMARY",
    "Sales: " + amount(metrics.totalSales),
    "Received: " + amount(metrics.received),
    "Customer outstanding: " + amount(metrics.customerDue),
    "Sales returns: " + amount(metrics.returnTotal),
    "Refunds paid: " + amount(metrics.refundTotal),
    "Gross profit: " + amount(metrics.grossProfit),
    "Operating expenses: " + amount(metrics.expenseTotal),
    "NET PROFIT: " + amount(metrics.netProfit),
    "",
    "PURCHASES & SUPPLIERS",
    "Purchases: " + amount(metrics.purchaseTotal),
    "Paid on purchases: " + amount(metrics.purchasePaid),
    "Additional supplier payments: " + amount(metrics.supplierPaymentTotal),
    "Total supplier cash paid: " + amount(metrics.totalSupplierCashPaid),
    "",
    "BUSINESS ACTIVITY",
    "Orders: " + Number(metrics.orders || 0),
    "Items sold: " + Number(metrics.itemsSold || 0),
    "Expense entries: " + Number(metrics.expenseEntries || 0),
    "Purchase entries: " + Number(metrics.purchaseEntries || 0),
    "Return entries: " + Number(metrics.returnEntries || 0),
    "",
    "INVENTORY ALERTS",
    "Out of stock: " + Number(metrics.outOfStockCount || 0),
    "Below minimum stock: " + Number(metrics.lowStockCount || 0)
  ];
  if (Array.isArray(metrics.stockAlerts) && metrics.stockAlerts.length) {
    lines.push(...metrics.stockAlerts.map(item =>
      "- " + item.name + ": " + item.quantity + " left (minimum " + item.minimum + ")"
    ));
  }
  lines.push("");
  lines.push("AUTHORITATIVE CLOUD CASH LEDGER");
  if (cashLedgerStatus === "ready" &&
      Number.isFinite(Number(metrics.cashIn)) &&
      Number.isFinite(Number(metrics.cashOut)) &&
      Number.isFinite(Number(metrics.cashNet))) {
    lines.push("Money in: " + amount(metrics.cashIn));
    lines.push("Money out: " + amount(metrics.cashOut));
    lines.push("Net movement: " + amount(metrics.cashNet));
  } else {
    lines.push("Not available — cloud ledger did not finish loading.");
  }
  lines.push("");
  lines.push("Net profit = gross profit minus operating expenses.");
  lines.push("Prepared by Al Syed Business Suite · Al Syed Group");
  return lines.join("\n");
}
