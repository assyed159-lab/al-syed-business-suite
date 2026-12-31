
import React, { useEffect, useRef, useState } from "react";
import BarcodeScanner from "./BarcodeScanner.jsx";
import {
  getCloudBranchInventory,
  saveCloudInventoryProduct,
  adjustCloudInventoryStock,
  archiveCloudInventoryProduct,
  saveCloudInventoryCategory,
  deleteCloudInventoryCategory
} from "./supabase.js";
import { normalizeWhatsAppNumber } from "./whatsappUtils.js";
import { buildCsv } from "./csvExportUtils.js";
import { parseInventoryQuantity } from "./inventoryQuantityUtils.js";
import { getVisibleStockMovements } from "./stockMovementHistoryUtils.js";
import { playPosFeedbackBeep, primePosFeedbackAudio } from "./posFeedbackSound.js";
import { isMobileScannerDevice } from "./scannerDevice.js";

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

export default function Inventory({ branchId = "", branchIsDefault = false, canCreateProducts = false, canEditProducts = false, canAdjustStock = false, canDeleteProducts = false, canManageCategories = false }) {
  const cameraScanningSupported = isMobileScannerDevice();
  const [products, setProducts] = useState([]);
  const [stockMovements, setStockMovements] = useState([]);
  const [categories, setCategories] = useState([]);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState("");
  const [movementTypeFilter, setMovementTypeFilter] = useState("all");
  const [movementFrom, setMovementFrom] = useState("");
  const [movementTo, setMovementTo] = useState("");
  const [movementSearch, setMovementSearch] = useState("");
  const [stockMovementVisible, setStockMovementVisible] = useState(200);
  const inventoryLoadSequence = useRef(0);

  useEffect(() => {
    setStockMovementVisible(200);
  }, [branchId, movementTypeFilter, movementFrom, movementTo, movementSearch]);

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

  const visibleStockMovements = getVisibleStockMovements(filteredStockMovements, stockMovementVisible);
  const movementNetChange = filteredStockMovements.reduce((sum, item) => sum + Number(item.quantityChange || 0), 0);

  function exportStockMovements() {
    const columns = ["Date & Time", "Product", "Product Code", "Movement Type", "Previous Stock", "Quantity Change", "New Stock", "Damaged Quantity", "Reference", "Reason"];
    const rows = filteredStockMovements.map(item => [
      item.createdAt || "", item.productName || "", item.productCode || "", item.movementType || "",
      item.previousQuantity ?? "", item.quantityChange ?? "", item.newQuantity ?? "", item.quantity ?? "",
      item.referenceLabel || item.referenceId || "", item.reason || ""
    ]);
    const csv = buildCsv([columns, ...rows]);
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

  async function refreshCloudInventory(showAlert = false) {
    const requestId = ++inventoryLoadSequence.current;
    if (!branchId) {
      setProducts([]);
      setCategories([]);
      setStockMovements([]);
      setInventoryError("Inventory load karne ke liye active branch select karein.");
      setInventoryLoading(false);
      return false;
    }
    setInventoryLoading(true);
    setInventoryError("");
    try {
      const result = await getCloudBranchInventory(branchId);
      if (requestId !== inventoryLoadSequence.current) return false;
      setProducts(result.products);
      setCategories(result.categories);
      setStockMovements(result.stockMovements);
      setInventoryLoading(false);
      if (showAlert) alert("Cloud inventory refreshed successfully!");
      return true;
    } catch (error) {
      if (requestId !== inventoryLoadSequence.current) return false;
      setInventoryError(error?.message || "Cloud inventory load nahi ho saki.");
      setInventoryLoading(false);
      return false;
    }
  }

  useEffect(() => {
    refreshCloudInventory();
    const refreshAfterTransaction = () => refreshCloudInventory();
    window.addEventListener("salesUpdated", refreshAfterTransaction);
    window.addEventListener("purchaseUpdated", refreshAfterTransaction);
    window.addEventListener("returnsUpdated", refreshAfterTransaction);
    return () => {
      inventoryLoadSequence.current += 1;
      window.removeEventListener("salesUpdated", refreshAfterTransaction);
      window.removeEventListener("purchaseUpdated", refreshAfterTransaction);
      window.removeEventListener("returnsUpdated", refreshAfterTransaction);
    };
  }, [branchId]);

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [newCategory, setNewCategory] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [editingProductId, setEditingProductId] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [showProductForm, setShowProductForm] = useState(false);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const scannerAudioReadyRef = useRef(null);

  function openBarcodeScanner() {
    if (!isMobileScannerDevice()) return;
    // Unlock audio synchronously from the trusted tap/click that opens the camera.
    scannerAudioReadyRef.current = primePosFeedbackAudio();
    setShowBarcodeScanner(true);
  }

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

  function startEditProduct(product) {
    if (!canEditProducts) {
      alert("Product price/details change karne ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    setEditingProductId(product.id);
    setForm({
      name: product.name || "",
      code: product.code || "",
      barcode: product.barcode || "",
      sku: product.sku || "",
      category: product.category || "",
      purchase: String(product.purchase ?? 0),
      sale: String(product.sale ?? 0),
      quantity: String(product.quantity ?? 0),
      minimumStock: String(product.minimumStock ?? 5)
    });
    setShowProductForm(true);
  }

  function cancelEditProduct() {
    setShowBarcodeScanner(false);
    setShowProductForm(false);
    setEditingProductId("");
    setForm({
      name: "", code: "", barcode: "", sku: "", category: "",
      purchase: "", sale: "", quantity: "", minimumStock: "5"
    });
  }

  useEffect(() => {
    if (!showProductForm) return undefined;
    const handleKeyDown = event => {
      if (event.key === "Escape") cancelEditProduct();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showProductForm]);

  function refreshProducts() {
    refreshCloudInventory(true);
  }

  function minimumOf(product) {
    return Number(product.minimumStock ?? 5);
  }

  async function recordManualStockChange(product, newQuantity, reason, movementType) {
    try {
      await adjustCloudInventoryStock({
        branchId,
        productId: product.id,
        expectedQuantity: Number(product.quantity || 0),
        newQuantity,
        reason,
        movementType,
        idempotencyKey: crypto.randomUUID()
      });
      await refreshCloudInventory();
      return true;
    } catch (error) {
      alert(error?.message || "Cloud stock adjustment save nahi ho saki. Inventory refresh karein.");
      await refreshCloudInventory();
      return false;
    }
  }

  function updateProductQty(product) {
    if (!canAdjustStock) {
      alert("Stock adjustment ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    const current = Number(product.quantity || 0);
    const answer = window.prompt(
      `Product: ${product.name}\nCurrent Stock: ${current}\n\nEnter new stock quantity:`,
      String(current)
    );
    if (answer === null) return;

    const quantity = parseInventoryQuantity(answer);
    if (quantity === null) {
      alert("Please enter a valid stock quantity (0 or more, up to 3 decimal places).");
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

    recordManualStockChange(product, quantity, reason.trim(), "adjustment").then(saved => {
      if (saved) alert(`${product.name} stock updated successfully!`);
    });
  }

  function addStock(product) {
    if (!canAdjustStock) {
      alert("Stock add karne ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    const current = Number(product.quantity || 0);
    const answer = window.prompt(
      `Product: ${product.name}\nCurrent Stock: ${current}\n\nHow many units are you adding?`,
      "1"
    );
    if (answer === null) return;

    const amount = parseInventoryQuantity(answer);
    if (amount === null || amount <= 0) {
      alert("Please enter a valid stock quantity greater than 0 (up to 3 decimal places).");
      return;
    }

    const reason = window.prompt("Stock add karne ki wajah likhein (required):", "New stock received");
    if (reason === null) return;
    if (!reason.trim()) {
      alert("Stock addition reason zaroor likhein.");
      return;
    }

    recordManualStockChange(product, current + amount, reason.trim(), "addition").then(saved => {
      if (saved) alert(`${amount} units added successfully!`);
    });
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

  async function addCategory(e) {
    e.preventDefault();
    if (!canManageCategories) {
      alert("Category create karne ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    const name = newCategory.trim();
    if (!name) return;
    if (name.length > 100) {
      alert("Category name 100 characters se zyada nahi ho sakta.");
      return;
    }
    if (categories.some(category => category.toLowerCase() === name.toLowerCase())) {
      alert("Category already exists!");
      return;
    }
    try {
      await saveCloudInventoryCategory({ name });
      setNewCategory("");
      await refreshCloudInventory();
      alert("Cloud category added successfully!");
    } catch (error) {
      alert(error?.message || "Category cloud database mein save nahi hui.");
    }
  }

  async function editCategory(oldName) {
    if (!canManageCategories) {
      alert("Category rename karne ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    const name = window.prompt("Enter new category name:", oldName);
    if (!name || !name.trim()) return;
    const cleanName = name.trim();
    if (cleanName.length > 100) {
      alert("Category name 100 characters se zyada nahi ho sakta.");
      return;
    }
    if (cleanName.toLowerCase() === oldName.toLowerCase()) return;
    if (categories.some(category => category.toLowerCase() === cleanName.toLowerCase())) {
      alert("Ye category pehle se maujood hai.");
      return;
    }
    try {
      await saveCloudInventoryCategory({ name: cleanName, oldName });
      if (selectedCategory === oldName) setSelectedCategory(cleanName);
      await refreshCloudInventory();
      alert("Cloud category renamed successfully!");
    } catch (error) {
      alert(error?.message || "Category rename nahi hui.");
    }
  }

  async function deleteCategory(name) {
    if (!canManageCategories) {
      alert("Category delete karne ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    const linkedProducts = products.filter(product => product.category === name).length;
    if (linkedProducts > 0) {
      alert(`Is category mein ${linkedProducts} product(s) hain. Pehle un products ki category change karein.`);
      return;
    }
    if (!window.confirm(`Delete ${name}?`)) return;
    try {
      await deleteCloudInventoryCategory(name);
      await refreshCloudInventory();
      alert("Cloud category deleted successfully!");
    } catch (error) {
      alert(error?.message || "Category delete nahi hui.");
    }
  }

  async function addProduct(e) {
    e.preventDefault();
    if (editingProductId && !canEditProducts) {
      alert("Product price/details change karne ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    if (!editingProductId && !canCreateProducts) {
      alert("New product create karne ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    if (!form.category || !categories.includes(form.category)) {
      alert("Please select a valid cloud category!");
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
    if (products.some(p => p.id !== editingProductId && cleanIdentifier(p.code) === cleanIdentifier(code))) {
      alert("This Item Code already exists!");
      return;
    }
    if (barcode && products.some(p => p.id !== editingProductId && cleanIdentifier(p.barcode) === cleanIdentifier(barcode))) {
      alert("This Barcode already exists!");
      return;
    }
    if (sku && products.some(p => p.id !== editingProductId && cleanIdentifier(p.sku) === cleanIdentifier(sku))) {
      alert("This SKU already exists!");
      return;
    }
    const purchase = Number(form.purchase);
    const sale = Number(form.sale);
    const quantity = parseInventoryQuantity(form.quantity);
    const minimumStock = Number(form.minimumStock);
    if (!Number.isFinite(purchase) || purchase < 0 || !Number.isFinite(sale) || sale < 0 ||
        quantity === null || !Number.isInteger(minimumStock) || minimumStock < 0) {
      alert("Please enter valid prices and stock quantities.");
      return;
    }
    const newProduct = {
      id: editingProductId || crypto.randomUUID(), name, code, barcode, sku, category: form.category,
      purchase, sale, quantity, minimumStock
    };
    try {
      await saveCloudInventoryProduct({ branchId, product: newProduct });
      window.dispatchEvent(new Event("inventoryUpdated"));
      const wasEditing = Boolean(editingProductId);
      cancelEditProduct();
      await refreshCloudInventory();
      alert(wasEditing ? "Product details cloud database mein update ho gayi hain!" : "Product cloud database mein successfully add ho gaya!");
    } catch (error) {
      alert(error?.message || "Product cloud database mein save nahi ho saka.");
    }
  }

  async function deleteProduct(id) {
    if (!canDeleteProducts) {
      alert("Product archive karne ki permission nahi hai. Owner se rabta karein.");
      return;
    }
    if (!window.confirm("Product ko inventory se archive karna hai? Purani sales history safe rahegi.")) return;
    try {
      await archiveCloudInventoryProduct({ branchId, productId: id });
      window.dispatchEvent(new Event("inventoryUpdated"));
      await refreshCloudInventory();
      alert("Product archive ho gaya. Purani sales history safe hai.");
    } catch (error) {
      alert(error?.message || "Product archive nahi ho saka.");
    }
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

    const matchesSearch = searchable.includes(search.trim().toLowerCase());
    const matchesCategory = selectedCategory === "all" || p.category === selectedCategory;

    const qty = Number(p.quantity || 0);
    const minimum = minimumOf(p);

    if (!matchesSearch || !matchesCategory) return false;
    if (activeTab === "low") return qty > 0 && qty <= minimum;
    if (activeTab === "out") return qty <= 0;
    if (activeTab === "reorder") return qty <= minimum;

    return true;
  });

  function exportFilteredProducts() {
    if (inventoryLoading || inventoryError || filtered.length === 0) return;
    const rows = [
      ["Product", "Item Code", "Barcode", "SKU", "Category", "Purchase Price", "Sale Price", "Current Stock", "Minimum Stock", "Total Purchase Cost", "Total Sale Value", "Expected Profit", "Stock Status"],
      ...filtered.map(product => {
        const quantity = Number(product.quantity || 0);
        const purchase = Number(product.purchase || 0);
        const sale = Number(product.sale || 0);
        const minimum = minimumOf(product);
        return [
          product.name, getProductCode(product), getBarcode(product), getSku(product),
          product.category, purchase, sale, quantity, minimum,
          quantity * purchase, quantity * sale, quantity * (sale - purchase),
          quantity <= 0 ? "Out of Stock" : quantity <= minimum ? "Low Stock" : "In Stock"
        ];
      })
    ];
    const csv = buildCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-inventory-" + (branchId || "branch") + "-" + date + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const cardStyle = {
    background: "white",
    border: `1px solid ${colors.border}`,
    borderRadius: 12,
    padding: "clamp(12px, 2vw, 18px)",
    marginBottom: 14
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
    <div className="as-inventory-page" style={{
      padding: "clamp(10px, 2.5vw, 20px)",
      color: colors.dark,
      background: "#f8fafc",
      minHeight: "100%"
    }}>
      <h2 style={{ marginBottom: 5 }}>Inventory Management</h2>
      <p style={{ color: "#64748b", marginTop: 0 }}>
        Cloud inventory: products, categories and audited stock changes are saved in Supabase and shared across authorized devices.
      </p>
      {inventoryLoading && <p style={{ color: colors.primary }}>Cloud inventory load ho rahi hai...</p>}
      {inventoryError && (
        <div style={{ padding: 12, marginBottom: 14, borderRadius: 8, background: "#fef2f2", color: colors.red }}>
          {inventoryError}
          <button type="button" onClick={() => refreshCloudInventory()} style={{ ...buttonStyle(colors.primary), marginLeft: 10 }}>Retry</button>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", margin: "8px 0 18px" }}>
        {canCreateProducts && <button type="button" onClick={() => { cancelEditProduct(); setShowProductForm(true); }} style={{ ...buttonStyle(colors.primary), padding: "12px 20px" }}>
          + Add New Product
        </button>}
      </div>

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
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: "0 0 4px" }}>Manage Categories</h3>
            <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>Add, rename and safely remove unused categories. Changes are saved to your cloud business inventory.</p>
          </div>
          <strong style={{ color: colors.primary }}>{categories.length} categories</strong>
        </div>

        {canManageCategories && <form onSubmit={addCategory} style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "end",
          marginTop: 16
        }}>
          <label style={{ flex: 1, minWidth: 220, fontWeight: 600, fontSize: 13 }}>
            New category name
            <input
              value={newCategory}
              onChange={e => setNewCategory(e.target.value)}
              placeholder="e.g. Jewelry, Cosmetics, Accessories"
              maxLength={100}
              required
              style={inputStyle}
            />
          </label>
          <button type="submit" style={{ ...buttonStyle(colors.primary), minHeight: 43 }}>
            + Add Category
          </button>
        </form>}

        {categories.length > 0 && (
          <input
            type="search"
            value={categorySearch}
            onChange={e => setCategorySearch(e.target.value)}
            placeholder="Find a category..."
            aria-label="Search categories"
            style={{ ...inputStyle, marginTop: 14 }}
          />
        )}

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))",
          gap: 12,
          marginTop: 14
        }}>
          {categories.filter(category => category.toLowerCase().includes(categorySearch.trim().toLowerCase())).map(category => {
            const productCount = products.filter(product => product.category === category).length;
            return (
              <div key={category} style={{
                border: `1px solid ${colors.border}`,
                borderRadius: 12,
                padding: 14,
                background: "white",
                boxShadow: "0 2px 8px rgba(15,23,42,.04)"
              }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
                  <strong style={{ overflowWrap: "anywhere" }}>{category}</strong>
                  <span style={{ whiteSpace: "nowrap", borderRadius: 20, padding: "4px 9px", background: colors.light, color: colors.primary, fontSize: 12, fontWeight: 700 }}>
                    {productCount} products
                  </span>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {canManageCategories && <button type="button" onClick={() => editCategory(category)} style={buttonStyle(colors.primary)}>
                    ✎ Rename
                  </button>}
                  {canManageCategories && <button type="button" onClick={() => deleteCategory(category)} disabled={productCount > 0} title={productCount > 0 ? "Move products to another category first" : "Delete unused category"} style={{ ...buttonStyle(productCount > 0 ? "#94a3b8" : colors.red), cursor: productCount > 0 ? "not-allowed" : "pointer", opacity: productCount > 0 ? .75 : 1 }}>
                    Delete
                  </button>}
                </div>
                {productCount > 0 && <p style={{ margin: "10px 0 0", color: "#64748b", fontSize: 12 }}>Move these products to another category before deleting.</p>}
              </div>
            );
          })}
        </div>
        {categories.length === 0 && <p style={{ color: "#64748b", marginBottom: 0 }}>Abhi koi category nahi. Upar se pehli category add karein.</p>}
        {categories.length > 0 && categories.every(category => !category.toLowerCase().includes(categorySearch.trim().toLowerCase())) && <p style={{ color: "#64748b" }}>No matching categories found.</p>}
      </section>

      {showBarcodeScanner && cameraScanningSupported && (
        <BarcodeScanner
          audioReady={scannerAudioReadyRef.current}
          onDetected={value => {
            update("barcode", value);
            setShowBarcodeScanner(false);
            // BarcodeScanner stops the camera before invoking this callback.
            playPosFeedbackBeep();
          }}
          onClose={() => setShowBarcodeScanner(false)}
        />
      )}

      {showProductForm && (
        <div onClick={cancelEditProduct} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,.48)", display: "flex", justifyContent: "flex-end" }}>
          <div role="dialog" aria-modal="true" aria-labelledby="inventory-product-drawer-title" onClick={event => event.stopPropagation()} style={{ width: "min(620px, 100vw)", height: "100%", overflowY: "auto", background: "#f8fafc", boxShadow: "-18px 0 48px rgba(15,23,42,.18)", padding: "22px clamp(16px, 3vw, 30px)", boxSizing: "border-box" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18 }}>
              <div>
                <h2 id="inventory-product-drawer-title" style={{ margin: 0, color: colors.dark }}>{editingProductId ? "Edit Product" : "New Product"}</h2>
                <p style={{ margin: "5px 0 0", color: "#64748b", fontSize: 13 }}>Product details and stock settings</p>
              </div>
              <button type="button" onClick={cancelEditProduct} aria-label="Close product form" style={{ ...buttonStyle("#e2e8f0"), color: colors.dark, fontSize: 20, padding: "7px 13px" }}>×</button>
            </div>
        <h3>{editingProductId ? "Edit Product Details" : "Add New Product"}</h3>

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
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                {cameraScanningSupported && (
                <button type="button" onClick={openBarcodeScanner}
                  style={{ ...buttonStyle(colors.primary), display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <span aria-hidden="true">▣</span> Scan with Camera
                </button>
                )}
                <span style={{ color: "#64748b", fontSize: 12, alignSelf: "center" }}>
                  USB/Bluetooth scanner bhi isi field mein kaam karta hai.
                </span>
              </div>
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
              {editingProductId ? "Current Stock (managed separately)" : "Opening Stock"}
              <input required type="number" min="0" step="0.001" value={form.quantity}
                onChange={e => update("quantity", e.target.value)} placeholder="0" style={inputStyle}
                disabled={Boolean(editingProductId)} />
            </label>

            <label>
              Minimum Stock Alert Level
              <input required type="number" min="0" step="1" value={form.minimumStock}
                onChange={e => update("minimumStock", e.target.value)} placeholder="5" style={inputStyle} />
            </label>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
            <button type="submit" style={buttonStyle(colors.green)}>
              {editingProductId ? "Save Product Changes" : "+ Save Product"}
            </button>
            {editingProductId && (
              <button type="button" onClick={cancelEditProduct} style={buttonStyle("#64748b")}>
                Cancel Edit
              </button>
            )}
          </div>
        </form>
          </div>
        </div>
      )}

      <section style={cardStyle}>
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center"
        }}>
          <h3>Product Stock ({products.length})</h3>
          <button type="button" onClick={refreshProducts} style={buttonStyle(colors.primary)} disabled={inventoryLoading}>
            {inventoryLoading ? "Refreshing..." : "Refresh Cloud Stock"}
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
          {tabButton("all", "All Products", products.length)}
          {tabButton("low", "Low Stock", lowStockProducts.length)}
          {tabButton("out", "Out of Stock", outOfStockProducts.length)}
          {tabButton("reorder", "Reorder", reorderProducts.length)}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 10, marginBottom: 16, alignItems: "center" }}>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name, item code, barcode or SKU..."
            aria-label="Search inventory products"
            style={{ ...inputStyle, marginTop: 0 }}
          />
          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            aria-label="Filter products by category"
            style={{ ...inputStyle, marginTop: 0 }}
          >
            <option value="all">All Categories ({products.length})</option>
            {categories.map(category => (
              <option key={category} value={category}>
                {category} ({products.filter(product => product.category === category).length})
              </option>
            ))}
          </select>
          {(search || selectedCategory !== "all" || activeTab !== "all") && (
            <button type="button" onClick={() => { setSearch(""); setSelectedCategory("all"); setActiveTab("all"); }} style={buttonStyle("#64748b")}>
              Clear Filters
            </button>
          )}
        </div>
        <p style={{ color: "#64748b", fontSize: 13, margin: "-6px 0 12px" }}>
          Showing {filtered.length} of {products.length} products
          {selectedCategory !== "all" ? ` in ${selectedCategory}` : ""}.
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          <button type="button" onClick={exportFilteredProducts} disabled={inventoryLoading || Boolean(inventoryError) || filtered.length === 0}
            style={{ ...buttonStyle("#0f766e"), opacity: !inventoryLoading && !inventoryError && filtered.length > 0 ? 1 : .55 }}>
            Export Visible Products CSV ({filtered.length})
          </button>
        </div>

        <div className="as-inventory-mobile-cards" aria-label="Inventory products">
          {filtered.map(p => {
            const qty = Number(p.quantity || 0);
            const minimum = minimumOf(p);
            const productPurchaseTotal = qty * Number(p.purchase || 0);
            const productSaleTotal = qty * Number(p.sale || 0);
            const productExpectedProfit = productSaleTotal - productPurchaseTotal;
            const status = qty <= 0
              ? { label: "Out of Stock", color: colors.red, background: "#fef2f2" }
              : qty <= minimum
                ? { label: "Low Stock", color: colors.orange, background: "#fff7ed" }
                : { label: "In Stock", color: colors.green, background: "#ecfdf5" };
            return (
              <article className="as-inventory-product-card" key={p.id || p.code}>
                <div className="as-inventory-product-card-head">
                  <div style={{ minWidth: 0 }}>
                    <strong className="as-inventory-product-name">{p.name}</strong>
                    <div className="as-inventory-product-code">Item Code: {getProductCode(p)}</div>
                  </div>
                  <span className="as-inventory-stock-status" style={{ color: status.color, background: status.background }}>
                    {status.label}
                  </span>
                </div>
                <div className="as-inventory-identifiers">
                  <span>Barcode: <strong>{getBarcode(p) || "—"}</strong></span>
                  <span>SKU: <strong>{getSku(p) || "—"}</strong></span>
                  <span>Category: <strong>{p.category || "—"}</strong></span>
                </div>
                <div className="as-inventory-product-metrics">
                  <div><span>Purchase</span><strong>Rs. {money(p.purchase)}</strong></div>
                  <div><span>Sale</span><strong>Rs. {money(p.sale)}</strong></div>
                  <div><span>Current Stock</span><strong>{qty}</strong></div>
                  <div><span>Minimum</span><strong>{minimum}</strong></div>
                </div>
                <div className="as-inventory-product-value">
                  <span>Stock Value: Rs. {money(productPurchaseTotal)}</span>
                  <strong style={{ color: productExpectedProfit >= 0 ? colors.green : colors.red }}>
                    Expected Profit: Rs. {money(productExpectedProfit)}
                  </strong>
                </div>
                <div className="as-inventory-product-actions" role="group" aria-label={`Actions for ${p.name}`}>
                  {canEditProducts && <button type="button" onClick={() => startEditProduct(p)} style={buttonStyle("#475569")}>Edit Details</button>}
                  {canAdjustStock && <button type="button" onClick={() => updateProductQty(p)} style={buttonStyle(colors.primary)}>Update Qty</button>}
                  {canAdjustStock && <button type="button" onClick={() => addStock(p)} style={buttonStyle(colors.green)}>+ Add Stock</button>}
                  {canDeleteProducts && <button type="button" onClick={() => deleteProduct(p.id)} style={buttonStyle(colors.red)}>Delete</button>}
                </div>
              </article>
            );
          })}
          {filtered.length === 0 && (
            <div className="as-inventory-empty-state">No products found. Search ya category filter change karein.</div>
          )}
        </div>

        <div className="as-inventory-desktop-table" style={{ overflowX: "auto" }}>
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
                        {canEditProducts && (
                          <button
                            type="button"
                            onClick={() => startEditProduct(p)}
                            style={buttonStyle("#475569")}
                          >
                            Edit Details
                          </button>
                        )}

                        {canAdjustStock && <button
                          type="button"
                          onClick={() => updateProductQty(p)}
                          style={buttonStyle(colors.primary)}
                        >
                          Update Qty
                        </button>}

                        {canAdjustStock && <button
                          type="button"
                          onClick={() => addStock(p)}
                          style={buttonStyle(colors.green)}
                        >
                          + Add Stock
                        </button>}

                        {canDeleteProducts && <button
                          type="button"
                          onClick={() => deleteProduct(p.id)}
                          style={buttonStyle(colors.red)}
                        >
                          Delete
                        </button>}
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
          Is branch ki cloud stock history: manual adjustments ke saath POS, purchases, returns aur exchanges se hone wali stock changes bhi record hoti hain.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end", marginBottom: 14 }}>
          <label style={{ minWidth: 220, flex: 2 }}>Search product, code, reference or reason
            <input type="search" value={movementSearch} onChange={event => setMovementSearch(event.target.value)} placeholder="Search stock history..." style={inputStyle} />
          </label>
          <label style={{ minWidth: 160, flex: 1 }}>Movement Type
            <select value={movementTypeFilter} onChange={event => setMovementTypeFilter(event.target.value)} style={inputStyle}>
              <option value="all">All movements</option><option value="addition">Manual addition</option><option value="adjustment">Manual adjustment</option>
              <option value="system">Business transaction</option>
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
          <div style={{ background: "#eff6ff", padding: 12, borderRadius: 8 }}><span style={{ color: "#64748b", fontSize: 12 }}>Business Transaction Movements</span><h3 style={{ margin: "5px 0 0" }}>{filteredStockMovements.filter(item => item.movementType === "system").length}</h3></div>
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
                {visibleStockMovements.map(movement => (
                  <tr key={movement.id}>
                    <td style={cellStyle}>{movement.createdAt ? new Date(movement.createdAt).toLocaleString() : "—"}</td>
                    <td style={cellStyle}>{movement.productName || "—"}<div style={{ color: "#64748b", fontSize: 12 }}>{movement.productCode || ""}</div></td>
                    <td style={cellStyle}>{({addition:"Manual addition",adjustment:"Manual adjustment",sale:"POS sale",purchase:"Purchase",return:"Customer return",exchange:"Exchange",damaged_return:"Damaged return",system:"Business transaction"})[movement.movementType] || movement.movementType || "—"}</td>
                    <td style={cellStyle}>{movement.previousQuantity ?? "—"}</td>
                    <td style={{ ...cellStyle, color: Number(movement.quantityChange || 0) >= 0 ? colors.green : colors.red }}>{movement.quantityChange == null ? "—" : (Number(movement.quantityChange) > 0 ? "+" : "") + Number(movement.quantityChange)}</td>
                    <td style={cellStyle}><strong>{movement.newQuantity ?? "—"}</strong></td>
                    <td style={cellStyle}>{movement.quantity ?? "—"}<div style={{ color: "#64748b", fontSize: 12 }}>{movement.referenceLabel || movement.referenceId || ""}</div></td>
                    <td style={cellStyle}>{movement.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 10 }}>
              <p style={{ color: "#64748b", margin: 0 }}>Showing {visibleStockMovements.length} of {filteredStockMovements.length} filtered movements. CSV export includes all filtered entries.</p>
              {filteredStockMovements.length > stockMovementVisible && <button type="button" onClick={() => setStockMovementVisible(current => Math.min(current + 200, filteredStockMovements.length))} style={buttonStyle(colors.primary)}>Load next 200</button>}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
