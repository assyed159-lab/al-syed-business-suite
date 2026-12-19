
import React, { useEffect, useState } from "react";
import { getBranchData, saveBranchData, saveBranchDataBatch } from "./storage.js";
import { normalizeWhatsAppNumber } from "./whatsappUtils.js";

const defaultCategories = [
  "Cosmetics", "Jewelry", "Skincare", "Makeup",
  "Hair Care", "Perfumes", "Watches", "Accessories"
];

const colors = {
  primary: "#6d28d9",
  dark: "#25213b",
  green: "#15803d",
  red: "#dc2626",
  orange: "#d97706",
  light: "#f5f3ff",
  border: "#e5e7eb"
};

const buttonStyle = (background) => ({
  background,
  color: "white",
  border: "none",
  borderRadius: 8,
  padding: "10px 16px",
  fontWeight: 600,
  cursor: "pointer"
});

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: 12,
  border: `1px solid ${colors.border}`,
  borderRadius: 8,
  background: "white",
  fontSize: 14,
  marginTop: 6
};

const cellStyle = {
  padding: 12,
  borderBottom: "1px solid #e5e7eb",
  textAlign: "left"
};

const money = value =>
  Number(value || 0).toLocaleString("en-PK", {
    maximumFractionDigits: 2
  });

const cleanIdentifier = value =>
  String(value || "").trim().toLowerCase();

const getProductCode = product => product.code || "";
const getBarcode = product => product.barcode || "";
const getSku = product => product.sku || "";
const STOCK_MOVEMENTS_KEY = "stock_movements";

export default function Inventory({ branchId = "", branchIsDefault = false }) {
  const [products, setProducts] = useState(() => getBranchData("products", branchId, [], branchIsDefault));
  const [stockMovements, setStockMovements] = useState(() => getBranchData(STOCK_MOVEMENTS_KEY, branchId, [], branchIsDefault));
  const [categories, setCategories] = useState(
    () => getBranchData("categories", branchId, defaultCategories, branchIsDefault) || defaultCategories
  );
  const [movementTypeFilter, setMovementTypeFilter] = useState("all");
  const [movementFrom, setMovementFrom] = useState("");
  const [movementTo, setMovementTo] = useState("");
  const [movementSearch, setMovementSearch] = useState("");

  const filteredStockMovements = stockMovements.filter(movement => {
    const type = String(movement.movementType || "adjustment");
    if (movementTypeFilter !== "all" && type !== movementTypeFilter) return false;
    const date = new Date(movement.createdAt || 0);
    if (movementFrom && (!Number.isFinite(date.getTime()) || date < new Date(movementFrom + "T00:00:00"))) return false;
    if (movementTo && (!Number.isFinite(date.getTime()) || date > new Date(movementTo + "T23:59:59.999"))) return false;
    const term = movementSearch.trim().toLowerCase();
    if (term) {
      const searchable = [
        movement.productName, movement.productCode, movement.referenceId,
        movement.referenceLabel, movement.reason, movement.movementType
      ].join(" ").toLowerCase();
      if (!searchable.includes(term)) return false;
    }
    return true;
  });

  const movementNetChange = filteredStockMovements.reduce((sum, item) => sum + Number(item.quantityChange || 0), 0);
  const damagedReturnQuantity = filteredStockMovements.filter(item => item.movementType === "damaged_return").reduce((sum, item) => sum + Number(item.quantity || 0), 0);

  function exportStockMovements() {
    const columns = ["Date & Time", "Product", "Product Code", "Movement Type", "Previous Stock", "Quantity Change", "New Stock", "Damaged Quantity", "Reference", "Reason"];
    const rows = filteredStockMovements.map(item => [
      item.createdAt || "", item.productName || "", item.productCode || "", item.movementType || "",
      item.previousQuantity ?? "", item.quantityChange ?? "", item.newQuantity ?? "", item.quantity ?? "",
      item.referenceLabel || item.referenceId || "", item.reason || ""
    ]);
    const csvCell = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const csv = "\uFEFF" + [columns, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "al-syed-stock-movements-" + (branchId || "branch") + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    setProducts(getBranchData("products", branchId, [], branchIsDefault));
    setStockMovements(getBranchData(STOCK_MOVEMENTS_KEY, branchId, [], branchIsDefault));
    setCategories(getBranchData("categories", branchId, defaultCategories, branchIsDefault) || defaultCategories);
  }, [branchId, branchIsDefault]);

  useEffect(() => {
    const refreshStockRecords = () => {
      setProducts(getBranchData("products", branchId, [], branchIsDefault));
      setStockMovements(getBranchData(STOCK_MOVEMENTS_KEY, branchId, [], branchIsDefault));
    };
    window.addEventListener("salesUpdated", refreshStockRecords);
    window.addEventListener("purchaseUpdated", refreshStockRecords);
    window.addEventListener("returnsUpdated", refreshStockRecords);
    return () => {
      window.removeEventListener("salesUpdated", refreshStockRecords);
      window.removeEventListener("purchaseUpdated", refreshStockRecords);
      window.removeEventListener("returnsUpdated", refreshStockRecords);
    };
  }, [branchId, branchIsDefault]);

  const [search, setSearch] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [activeTab, setActiveTab] = useState("all");

  const [form, setForm] = useState({
    name: "",
    code: "",
    barcode: "",
    sku: "",
    category: "",
    purchase: "",
    sale: "",
    quantity: "",
    minimumStock: "5"
  });

  function update(field, value) {
    setForm(old => ({ ...old, [field]: value }));
  }

  function refreshProducts() {
    setProducts(getBranchData("products", branchId, [], branchIsDefault));
    alert("Inventory refreshed successfully!");
  }

  function minimumOf(product) {
    return Number(product.minimumStock ?? 5);
  }

  function saveProductChanges(updated) {
    if (!saveBranchData("products", branchId, updated)) {
      alert("Product/inventory save nahi ho saka. Purana record unchanged rakha gaya hai.");
      return false;
    }
    setProducts(updated);
    return true;
  }

  function recordManualStockChange(product, newQuantity, reason, movementType) {
    const latestProducts = getBranchData("products", branchId, [], branchIsDefault);
    const latestMovements = getBranchData(STOCK_MOVEMENTS_KEY, branchId, [], branchIsDefault);
    const liveProduct = latestProducts.find(item => String(item.id) === String(product.id));
    if (!liveProduct) {
      alert("Product inventory mein ab available nahi. Refresh karke dobara try karein.");
      setProducts(latestProducts);
      setStockMovements(latestMovements);
      return false;
    }
    const previousQuantity = Number(liveProduct.quantity || 0);
    if (previousQuantity !== Number(product.quantity || 0)) {
      alert("Is product ka stock kisi doosri activity mein change ho chuka hai. Latest stock refresh kar diya hai; dobara adjustment karein.");
      setProducts(latestProducts);
      setStockMovements(latestMovements);
      return false;
    }
    const updatedProducts = latestProducts.map(item =>
      String(item.id) === String(product.id) ? { ...item, quantity: newQuantity } : item
    );
    const movement = {
      id: `stock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      productId: product.id || "",
      productName: product.name || "Unnamed product",
      productCode: getProductCode(product) || getBarcode(product) || getSku(product),
      movementType,
      quantityChange: newQuantity - previousQuantity,
      previousQuantity,
      newQuantity,
      reason,
      createdAt: new Date().toISOString()
    };
    const updatedMovements = [movement, ...(Array.isArray(latestMovements) ? latestMovements : [])].slice(0, 1000);

    const transactionSave = saveBranchDataBatch([
      { key: "products", data: updatedProducts },
      { key: STOCK_MOVEMENTS_KEY, data: updatedMovements }
    ], branchId);
    if (!transactionSave.success) {
      alert(transactionSave.rollbackSucceeded
        ? "Stock update save nahi hui. Stock aur movement history purani halat mein hain."
        : "Critical storage issue: stock rollback confirm nahi hua. Dobara adjustment na karein; inventory verify karein.");
      return false;
    }

    setProducts(updatedProducts);
    setStockMovements(updatedMovements);
    return true;
  }

  function updateProductQty(product) {
    const current = Number(product.quantity || 0);
    const answer = window.prompt(
      `Product: ${product.name}\nCurrent Stock: ${current}\n\nEnter new stock quantity:`,
      String(current)
    );
    if (answer === null) return;

    const quantity = Number(answer.trim());
    if (answer.trim() === "" || !Number.isInteger(quantity) || quantity < 0) {
      alert("Please enter a valid whole number (0 or more).");
      return;
    }
    if (quantity === current) {
      alert("New stock quantity purani quantity ke barabar hai.");
      return;
    }

    const reason = window.prompt("Stock adjustment ki wajah likhein (required):");
    if (reason === null) return;
    if (!reason.trim()) {
      alert("Stock adjustment reason zaroor likhein.");
      return;
    }

    if (recordManualStockChange(product, quantity, reason.trim(), "adjustment")) {
      alert(`${product.name} stock updated successfully!`);
    }
  }

  function addStock(product) {
    const current = Number(product.quantity || 0);
    const answer = window.prompt(
      `Product: ${product.name}\nCurrent Stock: ${current}\n\nHow many units are you adding?`,
      "1"
    );
    if (answer === null) return;

    const amount = Number(answer.trim());
    if (answer.trim() === "" || !Number.isInteger(amount) || amount <= 0) {
      alert("Please enter a valid whole number greater than 0.");
      return;
    }

    const reason = window.prompt("Stock add karne ki wajah likhein (required):", "New stock received");
    if (reason === null) return;
    if (!reason.trim()) {
      alert("Stock addition reason zaroor likhein.");
      return;
    }

    if (recordManualStockChange(product, current + amount, reason.trim(), "addition")) {
      alert(`${amount} units added successfully!`);
    }
  }

  const lowStockProducts = products.filter(p => {
    const qty = Number(p.quantity || 0);
    return qty > 0 && qty <= minimumOf(p);
  });

  const outOfStockProducts = products.filter(
    p => Number(p.quantity || 0) <= 0
  );

  const reorderProducts = products.filter(
    p => Number(p.quantity || 0) <= minimumOf(p)
  );

  const reorderDetails = reorderProducts.map(p => {
    const minimum = minimumOf(p);
    const current = Number(p.quantity || 0);
    const suggested = Math.max(0, minimum * 2 - current);
    const cost = suggested * Number(p.purchase || 0);

    return { ...p, minimum, current, suggested, cost };
  });

  const totalReorderCost = reorderDetails.reduce(
    (sum, p) => sum + p.cost,
    0
  );

  // Total value of stock currently available in the shop.
  const totalStockPurchaseValue = products.reduce(
    (sum, p) => sum + Number(p.quantity || 0) * Number(p.purchase || 0),
    0
  );

  const totalStockSaleValue = products.reduce(
    (sum, p) => sum + Number(p.quantity || 0) * Number(p.sale || 0),
    0
  );

  const totalExpectedStockProfit =
    totalStockSaleValue - totalStockPurchaseValue;

  const totalStockUnits = products.reduce(
    (sum, p) => sum + Number(p.quantity || 0),
    0
  );

  function addCategory(e) {
    e.preventDefault();
    const name = newCategory.trim();
    if (!name) return;

    const latestCategories = getBranchData("categories", branchId, [], branchIsDefault);
    if (latestCategories.some(c => c.toLowerCase() === name.toLowerCase())) {
      alert("Category already exists!");
      setCategories(latestCategories);
      return;
    }

    const updated = [...latestCategories, name];
    if (!saveBranchData("categories", branchId, updated)) {
      alert("Category save nahi hui. Purani category list unchanged hai.");
      return;
    }
    setCategories(updated);
    setNewCategory("");
    alert("Category added successfully!");
  }

  function editCategory(oldName) {
    const name = prompt("Enter new category name:", oldName);
    if (!name || !name.trim()) return;

    const cleanName = name.trim();
    const latestCategories = getBranchData("categories", branchId, [], branchIsDefault);
    const latestProducts = getBranchData("products", branchId, [], branchIsDefault);

    if (!latestCategories.includes(oldName)) {
      setCategories(latestCategories);
      setProducts(latestProducts);
      alert("Category ab available nahi. Latest inventory refresh kar di gayi hai.");
      return;
    }
    if (latestCategories.some(c =>
      c !== oldName && c.toLowerCase() === cleanName.toLowerCase()
    )) {
      alert("Category already exists!");
      return;
    }

    const updatedCategories = latestCategories.map(c =>
      c === oldName ? cleanName : c
    );

    const updatedProducts = latestProducts.map(p =>
      p.category === oldName ? { ...p, category: cleanName } : p
    );

    const categorySave = saveBranchDataBatch([
      { key: "products", data: updatedProducts },
      { key: "categories", data: updatedCategories }
    ], branchId);
    if (!categorySave.success) {
      alert(categorySave.rollbackSucceeded
        ? "Category rename save nahi hui. Category aur products purani halat mein hain."
        : "Critical storage issue: category update rollback confirm nahi hua. Records verify karein.");
      return;
    }
    setCategories(updatedCategories);
    setProducts(updatedProducts);
  }

  function deleteCategory(name) {
    const latestCategories = getBranchData("categories", branchId, [], branchIsDefault);
    const latestProducts = getBranchData("products", branchId, [], branchIsDefault);
    if (latestProducts.some(p => p.category === name)) {
      setProducts(latestProducts);
      alert("Move products to another category before deleting this category.");
      return;
    }

    if (!window.confirm(`Delete ${name}?`)) return;

    const updated = latestCategories.filter(c => c !== name);
    if (!saveBranchData("categories", branchId, updated)) {
      alert("Category delete nahi hui. Purani category list unchanged hai.");
      return;
    }
    setCategories(updated);
  }

  function addProduct(e) {
    e.preventDefault();

    if (!form.category) {
      alert("Please select a category!");
      return;
    }
    const latestCategories = getBranchData("categories", branchId, [], branchIsDefault);
    if (!latestCategories.includes(form.category)) {
      setCategories(latestCategories);
      alert("Selected category ab available nahi. Latest category list se dobara select karein.");
      return;
    }

    const name = form.name.trim();
    const code = form.code.trim();
    const barcode = form.barcode.trim();
    const sku = form.sku.trim();

    if (!name || !code) {
      alert("Product name and Item Code are required.");
      return;
    }

    const latestProducts = getBranchData("products", branchId, [], branchIsDefault);
    const duplicateCode = latestProducts.some(p =>
      cleanIdentifier(p.code) === cleanIdentifier(code)
    );

    const duplicateBarcode = barcode && latestProducts.some(p =>
      cleanIdentifier(p.barcode) === cleanIdentifier(barcode)
    );

    const duplicateSku = sku && latestProducts.some(p =>
      cleanIdentifier(p.sku) === cleanIdentifier(sku)
    );

    if (duplicateCode) {
      alert("This Item Code already exists!");
      return;
    }

    if (duplicateBarcode) {
      alert("This Barcode already exists!");
      return;
    }

    if (duplicateSku) {
      alert("This SKU already exists!");
      return;
    }

    const purchase = Number(form.purchase);
    const sale = Number(form.sale);
    const quantity = Number(form.quantity);
    const minimumStock = Number(form.minimumStock);

    if (
      !Number.isFinite(purchase) || purchase < 0 ||
      !Number.isFinite(sale) || sale < 0 ||
      !Number.isInteger(quantity) || quantity < 0 ||
      !Number.isInteger(minimumStock) || minimumStock < 0
    ) {
      alert("Please enter valid prices and stock quantities.");
      return;
    }

    const newProduct = {
      ...form,
      id: crypto.randomUUID(),
      name,
      code,
      barcode,
      sku,
      purchase,
      sale,
      quantity,
      minimumStock
    };

    if (!saveProductChanges([...latestProducts, newProduct])) return;

    setForm({
      name: "",
      code: "",
      barcode: "",
      sku: "",
      category: "",
      purchase: "",
      sale: "",
      quantity: "",
      minimumStock: "5"
    });

    alert("Product added successfully!");
  }

  function deleteProduct(id) {
    if (!window.confirm("Delete this product?")) return;

    const latestProducts = getBranchData("products", branchId, [], branchIsDefault);
    const updated = latestProducts.filter(p => String(p.id) !== String(id));
    if (updated.length === latestProducts.length) {
      setProducts(latestProducts);
      alert("Product record pehle hi remove ho chuka hai.");
      return;
    }
    saveProductChanges(updated);
  }

  function shareReorderWhatsApp() {
    if (!reorderDetails.length) {
      alert("Abhi koi product reorder list mein nahi hai.");
      return;
    }

    const enteredPhone = window.prompt(
      "Admin WhatsApp number (Pakistan: 03XXXXXXXXX):"
    );
    if (enteredPhone === null) return;

    const recipient = normalizeWhatsAppNumber(enteredPhone);
    if (!recipient) {
      alert("Valid admin WhatsApp number enter karein.");
      return;
    }

    const lines = [
      "AL SYED BUSINESS SUITE",
      "REORDER STOCK LIST",
      "Date: " + new Date().toLocaleDateString(),
      "",
      ...reorderDetails.map((p, index) =>
        `${index + 1}. ${p.name}\n` +
        `Item Code: ${getProductCode(p)}\n` +
        `Barcode: ${getBarcode(p) || "Not set"}\n` +
        `SKU: ${getSku(p) || "Not set"}\n` +
        `Category: ${p.category}\n` +
        `Current Stock: ${p.current}\n` +
        `Minimum Stock: ${p.minimum}\n` +
        `Order Quantity: ${p.suggested}\n` +
        `Purchase Price: Rs. ${money(p.purchase)}\n` +
        `Estimated Cost: Rs. ${money(p.cost)}`
      ),
      "",
      "TOTAL ESTIMATED PURCHASE COST: Rs. " +
        money(totalReorderCost),
      "",
      "Prepared by Al Syed Business Suite"
    ];

    const message = lines.join("\n");
    const url = "https://wa.me/" + recipient + "?text=" + encodeURIComponent(message);

    window.open(url, "_blank", "noopener,noreferrer");
  }

  const filtered = products.filter(p => {
    const searchable = [
      p.name,
      p.code,
      p.barcode,
      p.sku,
      p.category
    ].join(" ").toLowerCase();

    const matchesSearch = searchable.includes(search.toLowerCase());

    const qty = Number(p.quantity || 0);
    const minimum = minimumOf(p);

    if (!matchesSearch) return false;
    if (activeTab === "low") return qty > 0 && qty <= minimum;
    if (activeTab === "out") return qty <= 0;
    if (activeTab === "reorder") return qty <= minimum;

    return true;
  });

  const cardStyle = {
    background: "white",
    border: `1px solid ${colors.border}`,
    borderRadius: 12,
    padding: 18,
    marginBottom: 20
  };

  const tabButton = (tab, label, count) => (
    <button
      type="button"
      onClick={() => setActiveTab(tab)}
      style={{
        ...buttonStyle(activeTab === tab ? colors.primary : "#64748b"),
        marginBottom: 8
      }}
    >
      {label} ({count})
    </button>
  );

  return (
    <div style={{
      padding: 20,
      color: colors.dark,
      background: "#f8fafc",
      minHeight: "100%"
    }}>
      <h2 style={{ marginBottom: 5 }}>Inventory Management</h2>
      <p style={{ color: "#64748b", marginTop: 0 }}>
        Manage products, categories, stock alerts and reorder records.
      </p>

      <section style={cardStyle}>
        <h3>Stock Overview</h3>
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
          gap: 12
        }}>
          <div style={{ padding: 16, background: colors.light, borderRadius: 10 }}>
            <strong>Total Products</strong>
            <h2>{products.length}</h2>
          </div>
          <div style={{ padding: 16, background: "#fff7ed", borderRadius: 10 }}>
            <strong>Low Stock</strong>
            <h2 style={{ color: colors.orange }}>{lowStockProducts.length}</h2>
          </div>
          <div style={{ padding: 16, background: "#fef2f2", borderRadius: 10 }}>
            <strong>Out of Stock</strong>
            <h2 style={{ color: colors.red }}>{outOfStockProducts.length}</h2>
          </div>
          <div style={{ padding: 16, background: "#ecfdf5", borderRadius: 10 }}>
            <strong>Reorder Items</strong>
            <h2 style={{ color: colors.green }}>{reorderProducts.length}</h2>
          </div>
          <div style={{ padding: 16, background: "#eff6ff", borderRadius: 10 }}>
            <strong>Total Stock Pieces</strong>
            <h2>{totalStockUnits}</h2>
          </div>
          <div style={{ padding: 16, background: "#fefce8", borderRadius: 10 }}>
            <strong>Total Stock Purchase Value</strong>
            <h2>Rs. {money(totalStockPurchaseValue)}</h2>
          </div>
          <div style={{ padding: 16, background: "#f0fdf4", borderRadius: 10 }}>
            <strong>Total Stock Sale Value</strong>
            <h2>Rs. {money(totalStockSaleValue)}</h2>
          </div>
          <div style={{ padding: 16, background: "#ecfdf5", borderRadius: 10 }}>
            <strong>Expected Profit on Current Stock</strong>
            <h2 style={{ color: totalExpectedStockProfit >= 0 ? colors.green : colors.red }}>
              Rs. {money(totalExpectedStockProfit)}
            </h2>
          </div>
        </div>
      </section>

      <section style={cardStyle}>
        <h3>Stock Alerts</h3>

        {lowStockProducts.length === 0 && outOfStockProducts.length === 0 ? (
          <p style={{ color: colors.green }}>All products have sufficient stock.</p>
        ) : (
          <>
            {outOfStockProducts.map(p => (
              <div key={p.id || p.code} style={{
                padding: 12,
                background: "#fef2f2",
                borderRadius: 8,
                marginBottom: 8,
                color: colors.red
              }}>
                <strong>{p.name}</strong> — Out of Stock (0)
              </div>
            ))}

            {lowStockProducts.map(p => (
              <div key={p.id || p.code} style={{
                padding: 12,
                background: "#fff7ed",
                borderRadius: 8,
                marginBottom: 8,
                color: colors.orange
              }}>
                <strong>{p.name}</strong> — Low Stock ({p.quantity} left)
                <span> | Minimum: {minimumOf(p)}</span>
              </div>
            ))}
          </>
        )}
      </section>

      <section style={cardStyle}>
        <h3>Reorder Stock List</h3>
        <p style={{ color: "#64748b" }}>
          Products at or below their minimum stock level.
        </p>

        <button
          type="button"
          onClick={shareReorderWhatsApp}
          style={buttonStyle("#16a34a")}
        >
          Share Reorder List on WhatsApp
        </button>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
          gap: 12,
          marginTop: 16
        }}>
          <div style={{ background: colors.light, padding: 14, borderRadius: 8 }}>
            <strong>Reorder Products</strong>
            <h3>{reorderDetails.length}</h3>
          </div>
          <div style={{ background: "#ecfdf5", padding: 14, borderRadius: 8 }}>
            <strong>Estimated Cost</strong>
            <h3>Rs. {money(totalReorderCost)}</h3>
          </div>
        </div>

        <div style={{ overflowX: "auto", marginTop: 16 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 850 }}>
            <thead>
              <tr style={{ background: colors.light }}>
                {["Product", "Item Code", "Barcode", "SKU", "Current Stock", "Minimum", "Order Qty", "Purchase Cost"].map(h => (
                  <th key={h} style={cellStyle}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reorderDetails.map(p => (
                <tr key={p.id || p.code}>
                  <td style={cellStyle}>{p.name}</td>
                  <td style={cellStyle}>{getProductCode(p)}</td>
                  <td style={cellStyle}>{getBarcode(p) || "—"}</td>
                  <td style={cellStyle}>{getSku(p) || "—"}</td>
                  <td style={cellStyle}>{p.current}</td>
                  <td style={cellStyle}>{p.minimum}</td>
                  <td style={cellStyle}><strong>{p.suggested}</strong></td>
                  <td style={cellStyle}>Rs. {money(p.cost)}</td>
                </tr>
              ))}

              {reorderDetails.length === 0 && (
                <tr>
                  <td colSpan="8" style={{ padding: 20, textAlign: "center" }}>
                    No products need reordering right now.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section style={cardStyle}>
        <h3>Manage Categories ({categories.length})</h3>

        <form onSubmit={addCategory} style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap"
        }}>
          <input
            value={newCategory}
            onChange={e => setNewCategory(e.target.value)}
            placeholder="Enter new category name"
            required
            style={{ ...inputStyle, flex: 1, minWidth: 180 }}
          />
          <button type="submit" style={buttonStyle(colors.primary)}>
            + Add Category
          </button>
        </form>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 12,
          marginTop: 18
        }}>
          {categories.map(category => (
            <div key={category} style={{
              border: `1px solid ${colors.border}`,
              borderRadius: 10,
              padding: 13,
              background: colors.light
            }}>
              <strong style={{ display: "block", marginBottom: 12 }}>{category}</strong>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => editCategory(category)} style={buttonStyle(colors.primary)}>
                  ✎ Edit
                </button>
                <button type="button" onClick={() => deleteCategory(category)} style={buttonStyle(colors.red)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section style={cardStyle}>
        <h3>Add New Product</h3>

        <form onSubmit={addProduct}>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 14
          }}>
            <label>
              Product Name
              <input required placeholder="Enter product name" value={form.name}
                onChange={e => update("name", e.target.value)} style={inputStyle} />
            </label>

            <label>
              Item Code (Required)
              <input required placeholder="Enter unique item code" value={form.code}
                onChange={e => update("code", e.target.value)} style={inputStyle} />
            </label>

            <label>
              Barcode (Optional)
              <input placeholder="Scan or enter barcode" value={form.barcode}
                onChange={e => update("barcode", e.target.value)} style={inputStyle} />
            </label>

            <label>
              SKU (Optional)
              <input placeholder="Enter unique SKU" value={form.sku}
                onChange={e => update("sku", e.target.value)} style={inputStyle} />
            </label>

            <label>
              Category
              <select required value={form.category}
                onChange={e => update("category", e.target.value)} style={inputStyle}>
                <option value="">Select Category</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>

            <label>
              Purchase Price (Rs.)
              <input required type="number" min="0" step="0.01" value={form.purchase}
                onChange={e => update("purchase", e.target.value)} placeholder="0" style={inputStyle} />
            </label>

            <label>
              Sale Price (Rs.)
              <input required type="number" min="0" step="0.01" value={form.sale}
                onChange={e => update("sale", e.target.value)} placeholder="0" style={inputStyle} />
            </label>

            <label>
              Opening Stock
              <input required type="number" min="0" step="1" value={form.quantity}
                onChange={e => update("quantity", e.target.value)} placeholder="0" style={inputStyle} />
            </label>

            <label>
              Minimum Stock Alert Level
              <input required type="number" min="0" step="1" value={form.minimumStock}
                onChange={e => update("minimumStock", e.target.value)} placeholder="5" style={inputStyle} />
            </label>
          </div>

          <button type="submit" style={{ ...buttonStyle(colors.green), marginTop: 20 }}>
            + Save Product
          </button>
        </form>
      </section>

      <section style={cardStyle}>
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center"
        }}>
          <h3>Product Stock ({products.length})</h3>
          <button type="button" onClick={refreshProducts} style={buttonStyle(colors.primary)}>
            Refresh Stock
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
          {tabButton("all", "All Products", products.length)}
          {tabButton("low", "Low Stock", lowStockProducts.length)}
          {tabButton("out", "Out of Stock", outOfStockProducts.length)}
          {tabButton("reorder", "Reorder", reorderProducts.length)}
        </div>

        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search name, item code, barcode, SKU or category..."
          style={{ ...inputStyle, marginBottom: 16 }}
        />

        <div style={{ overflowX: "auto" }}>
          <table style={{
            width: "100%",
            borderCollapse: "collapse",
            background: "white",
            minWidth: 1450
          }}>
            <thead>
              <tr style={{ background: colors.light }}>
                {[
                  "Product", "Item Code", "Barcode", "SKU", "Category",
                  "Purchase / Piece", "Sale / Piece", "Stock",
                  "Total Purchase Cost", "Total Sale Value", "Expected Profit",
                  "Minimum", "Status", "Action"
                ].map(h => <th key={h} style={cellStyle}>{h}</th>)}
              </tr>
            </thead>

            <tbody>
              {filtered.map(p => {
                const qty = Number(p.quantity || 0);
                const minimum = minimumOf(p);
                const productPurchaseTotal = qty * Number(p.purchase || 0);
                const productSaleTotal = qty * Number(p.sale || 0);
                const productExpectedProfit = productSaleTotal - productPurchaseTotal;

                return (
                  <tr key={p.id || p.code}>
                    <td style={cellStyle}>{p.name}</td>
                    <td style={cellStyle}>{getProductCode(p)}</td>
                    <td style={cellStyle}>{getBarcode(p) || "—"}</td>
                    <td style={cellStyle}>{getSku(p) || "—"}</td>
                    <td style={cellStyle}>{p.category}</td>
                    <td style={cellStyle}>Rs. {money(p.purchase)}</td>
                    <td style={cellStyle}>Rs. {money(p.sale)}</td>
                    <td style={cellStyle}><strong>{qty}</strong></td>
                    <td style={cellStyle}>Rs. {money(productPurchaseTotal)}</td>
                    <td style={cellStyle}>Rs. {money(productSaleTotal)}</td>
                    <td style={cellStyle}>
                      <strong style={{
                        color: productExpectedProfit >= 0 ? colors.green : colors.red
                      }}>
                        Rs. {money(productExpectedProfit)}
                      </strong>
                    </td>
                    <td style={cellStyle}>{minimum}</td>
                    <td style={cellStyle}>
                      {qty <= 0 ? (
                        <strong style={{ color: colors.red }}>Out of Stock</strong>
                      ) : qty <= minimum ? (
                        <strong style={{ color: colors.orange }}>Low Stock</strong>
                      ) : (
                        <strong style={{ color: colors.green }}>In Stock</strong>
                      )}
                    </td>
                    <td style={cellStyle}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => updateProductQty(p)}
                          style={buttonStyle(colors.primary)}
                        >
                          Update Qty
                        </button>

                        <button
                          type="button"
                          onClick={() => addStock(p)}
                          style={buttonStyle(colors.green)}
                        >
                          + Add Stock
                        </button>

                        <button
                          type="button"
                          onClick={() => deleteProduct(p.id)}
                          style={buttonStyle(colors.red)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan="14" style={{
                    padding: 20,
                    textAlign: "center",
                    color: "#64748b"
                  }}>
                    No products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section style={cardStyle}>
        <h3>Stock Movement History</h3>
        <p style={{ color: "#64748b" }}>
          Is branch ki manual adjustments, POS sales, purchases, returns aur exchanges ki latest stock activity. Damaged/unsellable returns alag record hoti hain aur available stock mein add nahi hotin. History browser-local hai aur maximum 1,000 latest entries rakhti hai.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end", marginBottom: 14 }}>
          <label style={{ minWidth: 220, flex: 2 }}>Search product, code, reference or reason
            <input type="search" value={movementSearch} onChange={event => setMovementSearch(event.target.value)} placeholder="Search stock history..." style={inputStyle} />
          </label>
          <label style={{ minWidth: 160, flex: 1 }}>Movement Type
            <select value={movementTypeFilter} onChange={event => setMovementTypeFilter(event.target.value)} style={inputStyle}>
              <option value="all">All movements</option><option value="addition">Manual addition</option><option value="adjustment">Manual adjustment</option>
              <option value="sale">POS sale</option><option value="purchase">Purchase</option><option value="return">Customer return</option>
              <option value="exchange">Exchange</option><option value="damaged_return">Damaged return</option>
            </select>
          </label>
          <label style={{ minWidth: 145, flex: 1 }}>From
            <input type="date" value={movementFrom} onChange={event => setMovementFrom(event.target.value)} style={inputStyle} />
          </label>
          <label style={{ minWidth: 145, flex: 1 }}>To
            <input type="date" value={movementTo} onChange={event => setMovementTo(event.target.value)} style={inputStyle} />
          </label>
          <button type="button" onClick={() => { setMovementTypeFilter("all"); setMovementFrom(""); setMovementTo(""); setMovementSearch(""); }} style={buttonStyle("#64748b")}>Clear Filters</button>
          <button type="button" onClick={exportStockMovements} disabled={filteredStockMovements.length === 0} style={buttonStyle("#15803d")}>Export CSV ({filteredStockMovements.length})</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 14 }}>
          <div style={{ background: colors.light, padding: 12, borderRadius: 8 }}><span style={{ color: "#64748b", fontSize: 12 }}>Filtered Movements</span><h3 style={{ margin: "5px 0 0" }}>{filteredStockMovements.length}</h3></div>
          <div style={{ background: "#ecfdf5", padding: 12, borderRadius: 8 }}><span style={{ color: "#64748b", fontSize: 12 }}>Net Stock Change</span><h3 style={{ margin: "5px 0 0", color: movementNetChange >= 0 ? colors.green : colors.red }}>{movementNetChange > 0 ? "+" : ""}{movementNetChange}</h3></div>
          <div style={{ background: "#fff7ed", padding: 12, borderRadius: 8 }}><span style={{ color: "#64748b", fontSize: 12 }}>Damaged / Unsellable Qty</span><h3 style={{ margin: "5px 0 0" }}>{damagedReturnQuantity}</h3></div>
        </div>
        {filteredStockMovements.length === 0 ? (
          <p style={{ color: "#64748b" }}>Selected filters ke mutabiq koi stock movement nahi mili.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 950, borderCollapse: "collapse" }}>
              <thead><tr style={{ background: colors.light }}>
                {["Date & Time", "Product", "Type", "Previous", "Change", "New Stock", "Qty / Reference", "Reason"].map(h => <th key={h} style={cellStyle}>{h}</th>)}
              </tr></thead>
              <tbody>
                {filteredStockMovements.slice(0, 200).map(movement => (
                  <tr key={movement.id}>
                    <td style={cellStyle}>{movement.createdAt ? new Date(movement.createdAt).toLocaleString() : "—"}</td>
                    <td style={cellStyle}>{movement.productName || "—"}<div style={{ color: "#64748b", fontSize: 12 }}>{movement.productCode || ""}</div></td>
                    <td style={cellStyle}>{({addition:"Manual addition",adjustment:"Manual adjustment",sale:"POS sale",purchase:"Purchase",return:"Customer return",exchange:"Exchange",damaged_return:"Damaged return"})[movement.movementType] || movement.movementType || "—"}</td>
                    <td style={cellStyle}>{movement.previousQuantity ?? "—"}</td>
                    <td style={{ ...cellStyle, color: Number(movement.quantityChange || 0) >= 0 ? colors.green : colors.red }}>{movement.quantityChange == null ? "—" : (Number(movement.quantityChange) > 0 ? "+" : "") + Number(movement.quantityChange)}</td>
                    <td style={cellStyle}><strong>{movement.newQuantity ?? "—"}</strong></td>
                    <td style={cellStyle}>{movement.quantity ?? "—"}<div style={{ color: "#64748b", fontSize: 12 }}>{movement.referenceLabel || movement.referenceId || ""}</div></td>
                    <td style={cellStyle}>{movement.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredStockMovements.length > 200 && <p style={{ color: "#64748b" }}>Screen par latest 200 entries dikh rahi hain; CSV mein tamam {filteredStockMovements.length} filtered entries export hoti hain.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
