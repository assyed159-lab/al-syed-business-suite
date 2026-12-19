
import React, { useEffect, useState } from "react";
import { getBranchData, saveBranchData } from "./storage.js";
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
    setProducts(updated);
    saveBranchData("products", branchId, updated);
  }

  function recordManualStockChange(product, newQuantity, reason, movementType) {
    const previousQuantity = Number(product.quantity || 0);
    const updatedProducts = products.map(item =>
      item.id === product.id ? { ...item, quantity: newQuantity } : item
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
    const updatedMovements = [movement, ...(Array.isArray(stockMovements) ? stockMovements : [])].slice(0, 1000);

    if (!saveBranchData("products", branchId, updatedProducts)) {
      alert("Stock save nahi ho saka. Koi change apply nahi hua.");
      return false;
    }
    if (!saveBranchData(STOCK_MOVEMENTS_KEY, branchId, updatedMovements)) {
      saveBranchData("products", branchId, products);
      alert("Stock history save nahi hui; purana stock restore kar diya gaya.");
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

    if (categories.some(c => c.toLowerCase() === name.toLowerCase())) {
      alert("Category already exists!");
      return;
    }

    const updated = [...categories, name];
    setCategories(updated);
    saveBranchData("categories", branchId, updated);
    setNewCategory("");
    alert("Category added successfully!");
  }

  function editCategory(oldName) {
    const name = prompt("Enter new category name:", oldName);
    if (!name || !name.trim()) return;

    const cleanName = name.trim();

    if (categories.some(c =>
      c !== oldName && c.toLowerCase() === cleanName.toLowerCase()
    )) {
      alert("Category already exists!");
      return;
    }

    const updatedCategories = categories.map(c =>
      c === oldName ? cleanName : c
    );

    const updatedProducts = products.map(p =>
      p.category === oldName ? { ...p, category: cleanName } : p
    );

    setCategories(updatedCategories);
    saveProductChanges(updatedProducts);
    saveBranchData("categories", branchId, updatedCategories);
  }

  function deleteCategory(name) {
    if (products.some(p => p.category === name)) {
      alert("Move products to another category before deleting this category.");
      return;
    }

    if (!window.confirm(`Delete ${name}?`)) return;

    const updated = categories.filter(c => c !== name);
    setCategories(updated);
    saveBranchData("categories", branchId, updated);
  }

  function addProduct(e) {
    e.preventDefault();

    if (!form.category) {
      alert("Please select a category!");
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

    const duplicateCode = products.some(p =>
      cleanIdentifier(p.code) === cleanIdentifier(code)
    );

    const duplicateBarcode = barcode && products.some(p =>
      cleanIdentifier(p.barcode) === cleanIdentifier(barcode)
    );

    const duplicateSku = sku && products.some(p =>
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

    saveProductChanges([...products, newProduct]);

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

    const updated = products.filter(p => p.id !== id);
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
        <h3>Manual Stock Movement History</h3>
        <p style={{ color: "#64748b" }}>
          Manual stock additions and quantity adjustments for this branch. Sales and purchase movements are not included in this local history yet.
        </p>
        {stockMovements.length === 0 ? (
          <p style={{ color: "#64748b" }}>Abhi koi manual stock movement record nahi hua.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 850, borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: colors.light }}>
                  {["Date & Time", "Product", "Type", "Previous", "Change", "New Stock", "Reason"].map(h => (
                    <th key={h} style={cellStyle}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stockMovements.slice(0, 100).map(movement => (
                  <tr key={movement.id}>
                    <td style={cellStyle}>{movement.createdAt ? new Date(movement.createdAt).toLocaleString() : "—"}</td>
                    <td style={cellStyle}>{movement.productName || "—"}</td>
                    <td style={cellStyle}>{movement.movementType === "addition" ? "Stock Added" : "Adjustment"}</td>
                    <td style={cellStyle}>{Number(movement.previousQuantity || 0)}</td>
                    <td style={{ ...cellStyle, color: Number(movement.quantityChange || 0) >= 0 ? colors.green : colors.red }}>
                      {Number(movement.quantityChange || 0) > 0 ? "+" : ""}{Number(movement.quantityChange || 0)}
                    </td>
                    <td style={cellStyle}><strong>{Number(movement.newQuantity || 0)}</strong></td>
                    <td style={cellStyle}>{movement.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
