
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ShoppingCart, Plus, Minus, Trash2, Receipt, Search,
  RefreshCw, UserRound, Camera, CameraOff, ScanBarcode,
  Package, CreditCard, CheckCircle2, QrCode, ChevronDown
} from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";
import { getBranchData, saveBranchData } from "./storage.js";
import { calculateStockDeductions } from "./stockIdentityUtils.js";
import { STOCK_MOVEMENTS_KEY, appendStockMovements, buildStockMovementEntries } from "./stockMovementUtils.js";

const normalize = value => String(value || "").toLowerCase().trim();
const money = value => Number(value || 0).toLocaleString("en-PK", {
  maximumFractionDigits: 2
});

const inputStyle = {
  width: "100%",
  minWidth: 0,
  padding: "11px 12px",
  border: "1px solid #d7deea",
  borderRadius: 9,
  fontSize: 14,
  boxSizing: "border-box",
  background: "#fff"
};

const buttonStyle = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 7,
  padding: "10px 13px",
  border: "1px solid #d7deea",
  borderRadius: 9,
  background: "#fff",
  color: "#172554",
  fontWeight: 600,
  cursor: "pointer",
  fontSize: 13
};

export default function Sales({ branchId = "", branchIsDefault = false }) {
  const [customer, setCustomer] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerExpanded, setCustomerExpanded] = useState(false);
  const [productsExpanded, setProductsExpanded] = useState(false);
  const [customers, setCustomers] = useState(() => getBranchData("customers", branchId, [], branchIsDefault));
  const [products, setProducts] = useState(() => getBranchData("products", branchId, [], branchIsDefault));
  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [received, setReceived] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [voucherCode, setVoucherCode] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherMessage, setVoucherMessage] = useState("");
  const [items, setItems] = useState([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraMessage, setCameraMessage] = useState("");
  const [scanMessage, setScanMessage] = useState("");

  const scannerRef = useRef(null);
  const scannerInputRef = useRef(null);
  const scanLockRef = useRef(false);
  const scannerElementId = "alsyed-pos-camera-reader";
  const searchTimerRef = useRef(null);
  const lastScanRef = useRef({ value: "", time: 0 });

  useEffect(() => {
    setProducts(getBranchData("products", branchId, [], branchIsDefault));
    setCustomers(getBranchData("customers", branchId, [], branchIsDefault));
    setItems([]);
    setCustomer("");
    setCustomerPhone("");
    setSelectedCustomerId("");
    setVoucherCode("");
    setAppliedVoucher(null);
    setVoucherMessage("");
  }, [branchId, branchIsDefault]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);

      const scanner = scannerRef.current;
      if (scanner) {
        scanner.stop().catch(() => {}).finally(() => {
          try { scanner.clear(); } catch (error) {}
        });
      }
    };
  }, []);

  const getCustomerId = c => String(c.id ?? c._id ?? "");

  const selectedCustomer = customers.find(
    c => getCustomerId(c) === selectedCustomerId
  );

  function refreshProducts() {
    setProducts(getBranchData("products", branchId, [], branchIsDefault));
    setScanMessage("Inventory stock refreshed.");
  }

  function refreshCustomers() {
    const latest = getBranchData("customers", branchId, [], branchIsDefault);
    setCustomers(latest);
    setScanMessage(latest.length + " registered customers loaded.");
  }

  function handleCustomerChange(value) {
    setSelectedCustomerId(value);

    if (!value) {
      setCustomer("");
      setCustomerPhone("");
      return;
    }

    const found = customers.find(c => getCustomerId(c) === value);
    if (found) {
      setCustomer(found.name || "");
      setCustomerPhone(found.phone || "");
      setCustomerExpanded(false);
    }
  }

  function findProduct(identifier) {
    const value = normalize(identifier);
    if (!value) return null;

    const latest = getBranchData("products", branchId, products, branchIsDefault);

    return latest.find(p =>
      [p.code, p.barcode, p.sku].some(
        field => normalize(field) === value
      )
    ) || latest.find(p => normalize(p.name) === value);
  }

  function quantityInCart(product) {
    const productId = typeof product === "object" ? product?.id : null;
    const code = typeof product === "object" ? product?.code : product;
    return items
      .filter(item => productId
        ? String(item.productId || "") === String(productId) || (!item.productId && item.code === code)
        : item.code === code)
      .reduce((sum, item) => sum + item.quantity, 0);
  }

  function addItem(product, requestedQuantity = quantity) {
    const qty = Number(requestedQuantity);
    const latestProducts = getBranchData("products", branchId, products, branchIsDefault);

    const productMatches = product.id
      ? latestProducts.filter(p => String(p.id || "") === String(product.id))
      : latestProducts.filter(p => p.code === product.code);
    if (productMatches.length !== 1) {
      setScanMessage(productMatches.length > 1
        ? "Product code duplicate hai. Inventory mein unique product select/resolve karein."
        : "Product Inventory mein nahi mila.");
      return false;
    }
    const currentProduct = productMatches[0];

    if (!Number.isInteger(qty) || qty < 1) {
      alert("Valid quantity enter karein.");
      return false;
    }

    const available = Number(currentProduct.quantity || 0);
    const alreadyAdded = quantityInCart(currentProduct);

    if (qty + alreadyAdded > available) {
      alert(
        `Available stock sirf ${Math.max(0, available - alreadyAdded)} hai.`
      );
      return false;
    }

    setProducts(latestProducts);

    setItems(old => {
      const existing = old.find(
        item => currentProduct.id ? String(item.productId || "") === String(currentProduct.id) : (!item.productId && item.code === currentProduct.code)
      );

      if (existing) {
        return old.map(item =>
          (currentProduct.id ? String(item.productId || "") === String(currentProduct.id) : (!item.productId && item.code === currentProduct.code))
            ? { ...item, quantity: item.quantity + qty }
            : item
        );
      }

      return [
        ...old,
        {
          id: Date.now() + Math.random(),
          name: currentProduct.name,
          productId: currentProduct.id || null,
          code: currentProduct.code,
          barcode: currentProduct.barcode || "",
          sku: currentProduct.sku || "",
          price: Number(currentProduct.sale || 0),
          purchasePrice: Number(currentProduct.purchase || 0),
          quantity: qty
        }
      ];
    });

    setQuantity(1);
    setSearch("");
    setScanMessage(currentProduct.name + " cart mein add ho gaya.");
    return true;
  }

  function handleSearchChange(value) {
    setSearch(value);
  }

  function handleSearchSubmit(event) {
    event.preventDefault();

    const value = search.trim();
    if (!value) return;

    const exactMatches = products.filter(p =>
      [
        p.code,
        p.barcode,
        p.sku,
        p.name
      ].some(field => normalize(field) === normalize(value))
    );

    if (exactMatches.length === 1) {
      const success = addItem(exactMatches[0], 1);
      if (success) scannerInputRef.current?.focus();
      return;
    }

    if (exactMatches.length > 1) {
      setScanMessage("Multiple matching products hain. Neeche list se select karein.");
      return;
    }

    const exactProduct = findProduct(value);

    if (exactProduct) {
      addItem(exactProduct, 1);
      return;
    }

    setScanMessage("Product nahi mila. Search results mein product select karein.");
  }

  function handleCameraResult(decodedText) {
    if (scanLockRef.current) return;

    const now = Date.now();
    const previous = lastScanRef.current;

    if (
      previous.value === decodedText &&
      now - previous.time < 1800
    ) return;

    lastScanRef.current = { value: decodedText, time: now };
    scanLockRef.current = true;

    const product = findProduct(decodedText);

    if (product) {
      addItem(product, 1);
      setCameraMessage("Scanned: " + product.name);
    } else {
      setSearch(decodedText);
      setCameraMessage("Code mila, product Inventory mein nahi mila: " + decodedText);
    }

    setTimeout(() => {
      scanLockRef.current = false;
    }, 1400);
  }

  async function startCamera() {
    if (!window.isSecureContext) {
      setCameraMessage("Camera ke liye HTTPS website zaroori hai.");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraMessage("Is browser mein camera access available nahi.");
      return;
    }

    setCameraLoading(true);
    setCameraMessage("Camera start ho raha hai...");

    try {
      if (scannerRef.current) await stopCamera();

      const scanner = new Html5Qrcode(scannerElementId);
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: (width, height) => {
            const side = Math.floor(Math.min(width, height) * 0.7);
            return { width: side, height: side };
          },
          aspectRatio: 1
        },
        handleCameraResult,
        () => {}
      );

      setCameraOpen(true);
      setCameraMessage("Camera ready. Barcode ya QR code scan karein.");
    } catch (error) {
      try {
        if (scannerRef.current) {
          await scannerRef.current.stop();
          scannerRef.current.clear();
        }
      } catch (cleanupError) {}

      scannerRef.current = null;
      setCameraOpen(false);
      setCameraMessage(
        "Camera start nahi hua. Permission allow karein aur dobara try karein."
      );
    } finally {
      setCameraLoading(false);
    }
  }

  async function stopCamera() {
    const scanner = scannerRef.current;

    if (!scanner) {
      setCameraOpen(false);
      return;
    }

    setCameraLoading(true);

    try {
      await scanner.stop();
    } catch (error) {}

    try {
      scanner.clear();
    } catch (error) {}

    scannerRef.current = null;
    setCameraOpen(false);
    setCameraLoading(false);
    setCameraMessage("Camera scanner stopped.");
  }

  const filtered = useMemo(() => {
    const term = normalize(search);

    if (!term) return products;

    return products.filter(p =>
      `${p.name || ""} ${p.code || ""} ${p.barcode || ""} ${p.sku || ""} ${p.category || ""}`
        .toLowerCase()
        .includes(term)
    );
  }, [products, search]);

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  const manualDiscountAmount = Number(discount || 0);
  const voucherBase = Math.max(0, subtotal - manualDiscountAmount);
  const voucherDiscount = appliedVoucher ? Math.min(voucherBase, appliedVoucher.type === "percent" ? voucherBase * Number(appliedVoucher.value || 0) / 100 : Number(appliedVoucher.value || 0)) : 0;
  const discountAmount = manualDiscountAmount + voucherDiscount;
  const receivedAmount = Number(received || 0);
  const total = Math.max(0, subtotal - discountAmount);
  const remaining = Math.max(0, total - receivedAmount);
  const change = Math.max(0, receivedAmount - total);
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const loyaltyPointsEarned = selectedCustomer && total > 0 ? Math.floor(total / 100) : 0;

  function changeCartQuantity(id, amount) {
    const item = items.find(i => i.id === id);
    if (!item) return;

    const nextQuantity = item.quantity + amount;
    if (nextQuantity < 1) return;

    const latestProducts = getBranchData("products", branchId, products, branchIsDefault);
    const product = latestProducts.find(p => p.code === item.code);

    if (!product) {
      alert("Product Inventory mein nahi mila.");
      return;
    }

    const otherCartQuantity = items
      .filter(i => i.code === item.code && i.id !== id)
      .reduce((sum, i) => sum + i.quantity, 0);

    if (
      nextQuantity + otherCartQuantity >
      Number(product.quantity || 0)
    ) {
      alert(
        `Available stock sirf ${Math.max(
          0,
          Number(product.quantity || 0) - otherCartQuantity
        )} hai.`
      );
      return;
    }

    setItems(old =>
      old.map(i =>
        i.id === id ? { ...i, quantity: nextQuantity } : i
      )
    );
  }

  function removeItem(id) {
    setItems(old => old.filter(item => item.id !== id));
  }

  function clearCart() {
    if (!items.length) return;

    if (!window.confirm("Clear all products from this sale?")) return;

    setItems([]);
    setScanMessage("Cart cleared.");
  }

  function applyVoucher() {
    const code = voucherCode.trim().toUpperCase().replace(/\\s+/g, "");
    if (!code) { setVoucherMessage("Voucher code enter karein."); return; }
    const list = getBranchData("vouchers", branchId, [], branchIsDefault);
    const voucher = list.find(item => String(item.code || "").toUpperCase() === code);
    if (!voucher) { setAppliedVoucher(null); setVoucherMessage("Voucher code nahi mila."); return; }
    const today = new Date().toISOString().slice(0, 10);
    if (voucher.active === false || (voucher.expiresOn && voucher.expiresOn < today) || (voucher.maxUses != null && Number(voucher.usedCount || 0) >= Number(voucher.maxUses))) { setAppliedVoucher(null); setVoucherMessage("Voucher inactive, expired, ya redemption limit complete hai."); return; }
    if (voucherBase < Number(voucher.minPurchase || 0)) { setAppliedVoucher(null); setVoucherMessage("Minimum purchase " + money(voucher.minPurchase) + " honi chahiye."); return; }
    const amount = voucher.type === "percent" ? voucherBase * Number(voucher.value || 0) / 100 : Number(voucher.value || 0);
    const finalDiscount = Math.min(voucherBase, amount);
    if (!(finalDiscount > 0)) { setAppliedVoucher(null); setVoucherMessage("Voucher discount calculate nahi ho saka."); return; }
    setAppliedVoucher({ id: voucher.id, code: voucher.code, type: voucher.type, value: Number(voucher.value), discount: Number(finalDiscount.toFixed(2)) });
    setVoucherMessage("Voucher applied: Rs. " + money(finalDiscount) + " discount.");
  }

  function removeVoucher() { setAppliedVoucher(null); setVoucherMessage("Voucher remove kar diya gaya."); }

  function saveSale() {
    if (!items.length) {
      alert("Pehle Inventory se product select karein.");
      return;
    }

    if (
      !Number.isFinite(discountAmount) ||
      discountAmount < 0 ||
      discountAmount > subtotal
    ) {
      alert("Discount valid enter karein.");
      return;
    }

    if (!Number.isFinite(receivedAmount) || receivedAmount < 0) {
      alert("Payment amount valid enter karein.");
      return;
    }

    const latestVoucherList = getBranchData("vouchers", branchId, [], branchIsDefault);
    const previousVoucherList = latestVoucherList;
    let updatedVoucherList = latestVoucherList;
    if (appliedVoucher) {
      const liveVoucher = latestVoucherList.find(item => item.id === appliedVoucher.id && String(item.code || "").toUpperCase() === appliedVoucher.code);
      const today = new Date().toISOString().slice(0, 10);
      if (!liveVoucher || liveVoucher.active === false || (liveVoucher.expiresOn && liveVoucher.expiresOn < today) || (liveVoucher.maxUses != null && Number(liveVoucher.usedCount || 0) >= Number(liveVoucher.maxUses)) || voucherBase < Number(liveVoucher.minPurchase || 0)) {
        alert("Voucher ab valid nahi raha. Voucher dobara apply karein."); setAppliedVoucher(null); return;
      }
      const liveDiscount = liveVoucher.type === "percent" ? voucherBase * Number(liveVoucher.value || 0) / 100 : Number(liveVoucher.value || 0);
      if (Number(Math.min(voucherBase, liveDiscount).toFixed(2)) !== Number(appliedVoucher.discount.toFixed(2))) { alert("Voucher discount change ho gaya hai. Dobara apply karein."); setAppliedVoucher(null); return; }
      updatedVoucherList = latestVoucherList.map(item => item.id === liveVoucher.id ? { ...item, usedCount: Number(item.usedCount || 0) + 1, lastRedeemedAt: new Date().toISOString() } : item);
    }

    const latestProducts = getBranchData("products", branchId, [], branchIsDefault);

    for (const item of items) {
      const product = latestProducts.find(p => p.code === item.code);

      if (!product) {
        alert(`${item.name} Inventory mein nahi mila.`);
        return;
      }

      if (Number(product.quantity || 0) < item.quantity) {
        alert(
          `${item.name} ka stock ab sirf ${product.quantity} hai. Sale save nahi hui.`
        );
        setProducts(latestProducts);
        return;
      }
    }

    const saleItems = items.map(item => {
      const gross = item.price * item.quantity;
      const itemDiscount =
        subtotal > 0 ? discountAmount * (gross / subtotal) : 0;

      const netSale = gross - itemDiscount;
      const cost = item.purchasePrice * item.quantity;

      return {
        name: item.name,
        productId: item.productId || null,
        code: item.code,
        barcode: item.barcode || "",
        sku: item.sku || "",
        price: item.price,
        purchasePrice: item.purchasePrice,
        quantity: item.quantity,
        discount: Number(itemDiscount.toFixed(2)),
        total: Number(netSale.toFixed(2)),
        cost: Number(cost.toFixed(2)),
        profit: Number((netSale - cost).toFixed(2))
      };
    });

    const totalProfit = Number(
      saleItems.reduce((sum, item) => sum + item.profit, 0).toFixed(2)
    );

    const now = new Date();

    const sale = {
      id: "INV-" + Date.now(),
      customer: selectedCustomer
        ? selectedCustomer.name || ""
        : customer.trim(),
      customerId: selectedCustomer
        ? selectedCustomer.id ?? selectedCustomer._id ?? null
        : null,
      customerPhone: selectedCustomer
        ? selectedCustomer.phone || ""
        : customerPhone.trim(),
      customerAddress: selectedCustomer
        ? selectedCustomer.address || ""
        : "",
      customerMembership: selectedCustomer
        ? selectedCustomer.membership || "Basic"
        : "",
      loyaltyPointsEarned,
      items: saleItems,
      subtotal,
      discount: discountAmount,
      manualDiscount: manualDiscountAmount,
      voucherDiscount: Number(voucherDiscount.toFixed(2)),
      voucherCode: appliedVoucher?.code || "",
      total,
      cost: Number(
        saleItems.reduce((sum, item) => sum + item.cost, 0).toFixed(2)
      ),
      profit: totalProfit,
      received: receivedAmount,
      paymentMethod,
      remaining,
      change,
      date: now.toLocaleString(),
      createdAt: now.toISOString()
    };

    const stockResult = calculateStockDeductions(latestProducts, items);
    if (!stockResult.ok) {
      if (appliedVoucher) saveBranchData("vouchers", branchId, previousVoucherList);
      alert(stockResult.error === "duplicate"
        ? "Product code duplicate hai. Sale cancel kar di gayi; pehle inventory codes resolve karein."
        : stockResult.error === "invalid_quantity"
          ? "Product quantity invalid hai. Sale cancel kar di gayi."
          : "Sale ka product inventory mein uniquely match nahi hua. Sale cancel kar di gayi.");
      return;
    }
    const updatedProducts = latestProducts.map((product, index) => {
      const sold = stockResult.deductions.get(index) || 0;
      return sold ? { ...product, quantity: Number(product.quantity || 0) - sold } : product;
    });

    const oldSales = getBranchData("sales", branchId, [], branchIsDefault);

    // Save voucher redemption, stock, and invoice with rollback on later failure.
    if (appliedVoucher && !saveBranchData("vouchers", branchId, updatedVoucherList)) { alert("Voucher redemption save nahi hui. Sale cancel kar di gayi."); return; }
    const productsSaved = saveBranchData("products", branchId, updatedProducts);

    if (!productsSaved) {
      if (appliedVoucher) saveBranchData("vouchers", branchId, previousVoucherList);
      alert("Sale save nahi hui: inventory update save nahi ho saka. Stock unchanged rakhein aur dobara koshish karein.");
      return;
    }

    const oldMovements = getBranchData(STOCK_MOVEMENTS_KEY, branchId, [], branchIsDefault);
    const saleMovements = buildStockMovementEntries(latestProducts, updatedProducts, {
      movementType: "sale",
      referenceId: sale.id,
      referenceLabel: sale.id,
      createdAt: sale.createdAt
    });
    const updatedMovements = appendStockMovements(oldMovements, saleMovements);
    if (!saveBranchData(STOCK_MOVEMENTS_KEY, branchId, updatedMovements)) {
      const stockRolledBack = saveBranchData("products", branchId, latestProducts);
      const voucherRolledBack = !appliedVoucher || saveBranchData("vouchers", branchId, previousVoucherList);
      alert(stockRolledBack && voucherRolledBack
        ? "Sale history save nahi hui; stock aur voucher restore kar diye gaye."
        : "Critical storage error: sale movement save nahi hui aur rollback confirm nahi ho saka. Inventory verify karein.");
      return;
    }

    const salesSaved = saveBranchData("sales", branchId, [...oldSales, sale]);

    if (!salesSaved) {
      const stockRolledBack = saveBranchData("products", branchId, latestProducts);
      const movementsRolledBack = saveBranchData(STOCK_MOVEMENTS_KEY, branchId, oldMovements);
      const voucherRolledBack = !appliedVoucher || saveBranchData("vouchers", branchId, previousVoucherList);

      alert(
        stockRolledBack && movementsRolledBack && voucherRolledBack
          ? "Sale save nahi hui. Inventory, stock history aur voucher restore kar diye gaye."
          : "Critical storage error: sale save nahi hui aur rollback confirm nahi ho saka. Dobara sale enter na karein; inventory aur stock history verify karein."
      );
      return;
    }

    window.dispatchEvent(new Event("salesUpdated"));
    setProducts(updatedProducts);

    alert(
      "Sale successfully saved!\n" +
      "Invoice: " + sale.id +
      "\nTotal: Rs. " + money(total) +
      "\nProfit: Rs. " + money(totalProfit) +
      "\nRemaining: Rs. " + money(remaining) +
      "\nInventory stock updated."
    );

    setCustomer("");
    setCustomerPhone("");
    setSelectedCustomerId("");
    setCustomerExpanded(false);
    setProductsExpanded(false);
    setItems([]);
    setDiscount(0);
    setReceived(0);
    setPaymentMethod("Cash");
    setVoucherCode("");
    setAppliedVoucher(null);
    setVoucherMessage("");
    setSearch("");
    setQuantity(1);
    setScanMessage("Sale saved successfully.");
  }

  const cardStyle = {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    padding: 16,
    minWidth: 0
  };

  const sectionTitle = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 16,
    fontWeight: 750,
    margin: "0 0 15px",
    color: "#172554"
  };

  const customerSummary = selectedCustomer
    ? `${selectedCustomer.name || "Customer"}${selectedCustomer.phone ? " · " + selectedCustomer.phone : ""}`
    : customer || customerPhone
      ? `${customer || "Customer"}${customerPhone ? " · " + customerPhone : ""}`
      : "Walk-in / Add customer (optional)";

  return (
    <div className="panel" style={{ maxWidth: 1500, margin: "0 auto" }}>
      <style>{`
        .pos-layout {
          display:grid;
          grid-template-columns:minmax(0,1.15fr) minmax(340px,.85fr);
          gap:18px;
          align-items:start;
        }
        .pos-products {
          display:grid;
          grid-template-columns:repeat(auto-fill,minmax(165px,1fr));
          gap:11px;
        }
        .pos-product {
          text-align:left;
          padding:13px;
          border:1px solid #dbe3ef;
          border-radius:11px;
          background:#fff;
          color:#172554;
          cursor:pointer;
          min-width:0;
        }
        .pos-product:disabled { opacity:.5; cursor:not-allowed; }
        .pos-cart-row {
          display:flex;
          justify-content:space-between;
          align-items:center;
          gap:12px;
          padding:13px 0;
          border-bottom:1px solid #e8edf4;
        }
        .pos-stat-grid {
          display:grid;
          grid-template-columns:repeat(3,minmax(0,1fr));
          gap:9px;
        }
        .pos-stat {
          padding:12px;
          border:1px solid #e2e8f0;
          border-radius:10px;
          background:#f8fafc;
          min-width:0;
        }
        .pos-stat strong {
          display:block;
          font-size:16px;
          overflow-wrap:anywhere;
        }
        .pos-cart-controls {
          display:flex;
          align-items:center;
          gap:7px;
          flex-wrap:wrap;
        }
        .pos-cart-controls button { min-width:34px; min-height:34px; }

        .pos-customer-mobile-toggle,
        .pos-products-mobile-toggle {
          display:none;
        }
        .pos-customer-desktop-title {
          display:flex;
        }
        .pos-customer-content {
          overflow:visible;
        }
        .pos-products-content {
          display:block;
        }
        .pos-mobile-checkout { display:none; }

        @media(max-width:900px) {
          .pos-layout { grid-template-columns:1fr; }
        }

        @media(max-width:650px) {
          .pos-products { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
          .pos-stat-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .pos-cart-row { align-items:flex-start; flex-direction:column; }
          .pos-cart-controls { width:100%; justify-content:space-between; }

          .pos-customer-mobile-toggle {
            display:flex;
            width:100%;
            align-items:center;
            justify-content:space-between;
            gap:10px;
            padding:0;
            border:0;
            background:transparent;
            color:#172554;
            text-align:left;
            cursor:pointer;
          }
          .pos-customer-desktop-title {
            display:none !important;
          }
          .pos-customer-summary {
            display:block;
            color:#64748b;
            font-size:12px;
            margin-top:4px;
            overflow-wrap:anywhere;
          }
          .pos-customer-content {
            max-height:0;
            opacity:0;
            overflow:hidden;
            visibility:hidden;
            transition:
              max-height .32s ease,
              opacity .22s ease,
              margin-top .32s ease;
            margin-top:0;
          }
          .pos-customer-content.is-open {
            max-height:650px;
            opacity:1;
            visibility:visible;
            overflow:visible;
            margin-top:15px;
          }

          /* Mobile-only product browser */
          .pos-products-mobile-toggle {
            display:flex;
            width:100%;
            align-items:center;
            justify-content:space-between;
            gap:10px;
            padding:12px 13px;
            margin:0 0 10px;
            border:1px solid #bfdbfe;
            border-radius:10px;
            background:#eff6ff;
            color:#1e40af;
            font-size:13px;
            font-weight:700;
            cursor:pointer;
          }
          .pos-products-mobile-toggle:active {
            background:#dbeafe;
          }
          .pos-products-content {
            max-height:0;
            opacity:0;
            overflow:hidden;
            visibility:hidden;
            transition:
              max-height .4s ease,
              opacity .25s ease,
              margin-top .3s ease;
            margin-top:0;
          }
          .pos-products-content.is-open {
            max-height:5000px;
            opacity:1;
            visibility:visible;
            overflow:visible;
            margin-top:8px;
          }

          .pos-desktop-save { display:none !important; }
          .pos-mobile-checkout {
            display:block;
            position:fixed;
            left:0;
            right:0;
            bottom:0;
            z-index:1000;
            padding:10px 13px calc(10px + env(safe-area-inset-bottom));
            background:#fff;
            border-top:1px solid #dbe3ef;
            box-shadow:0 -5px 20px rgba(15,23,42,.12);
          }
          .pos-mobile-checkout-inner {
            max-width:760px;
            margin:auto;
            display:flex;
            align-items:center;
            gap:12px;
          }
          .pos-mobile-total { flex:1; min-width:0; }
          .pos-mobile-total small {
            display:block;
            color:#64748b;
            font-size:11px;
          }
          .pos-mobile-total strong {
            display:block;
            color:#172554;
            font-size:19px;
            overflow-wrap:anywhere;
          }
          .pos-mobile-save {
            border:0;
            border-radius:10px;
            background:#15803d;
            color:white;
            padding:13px 17px;
            min-height:46px;
            font-weight:750;
            display:flex;
            align-items:center;
            justify-content:center;
            gap:7px;
            white-space:nowrap;
          }
          .pos-mobile-save:disabled {
            background:#94a3b8;
          }
          .pos-layout { padding-bottom:10px; }
          .panel { padding-bottom:95px !important; }
        }
      `}</style>

      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
        marginBottom: 18
      }}>
        <div>
          <h2 style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            margin: "0 0 5px",
            color: "#172554"
          }}>
            <ShoppingCart size={23} /> Professional POS
          </h2>
          <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>
            Smart billing, product scanning and payment management
          </p>
        </div>
        <button type="button" style={buttonStyle} onClick={refreshProducts}>
          <RefreshCw size={16} /> Refresh Stock
        </button>
      </div>

      <div className="pos-layout">
        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <section style={cardStyle}>
            <h3 style={sectionTitle} className="pos-customer-desktop-title">
              <UserRound size={19} /> Customer Details
            </h3>

            <button
              type="button"
              className="pos-customer-mobile-toggle"
              aria-expanded={customerExpanded}
              onClick={() => setCustomerExpanded(open => !open)}
            >
              <span style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                minWidth: 0
              }}>
                <UserRound size={20} />
                <span style={{ minWidth: 0 }}>
                  <strong style={{ display: "block", fontSize: 15 }}>
                    Customer Details
                  </strong>
                  <span className="pos-customer-summary">
                    {customerSummary}
                  </span>
                </span>
              </span>
              <ChevronDown
                size={20}
                style={{
                  flexShrink: 0,
                  transition: "transform .25s ease",
                  transform: customerExpanded ? "rotate(180deg)" : "rotate(0deg)"
                }}
              />
            </button>

            <div className={
              "pos-customer-content" +
              (customerExpanded ? " is-open" : "")
            }>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap"
              }}>
                <label style={{ fontSize: 13, fontWeight: 650 }}>
                  Registered Customer
                </label>
                <button type="button" style={buttonStyle} onClick={refreshCustomers}>
                  <RefreshCw size={14} /> Refresh Customers
                </button>
              </div>

              <select
                value={selectedCustomerId}
                onChange={e => handleCustomerChange(e.target.value)}
                style={{ ...inputStyle, marginTop: 8, marginBottom: 12 }}
              >
                <option value="">Walk-in / New Customer</option>
                {customers.map(c => (
                  <option key={getCustomerId(c)} value={getCustomerId(c)}>
                    {c.name || "Unnamed Customer"}
                    {c.phone ? ` - ${c.phone}` : ""}
                  </option>
                ))}
              </select>

              {!selectedCustomer && (
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
                  gap: 10
                }}>
                  <div>
                    <label style={{ fontSize: 13, fontWeight: 600 }}>Customer Name</label>
                    <input
                      style={{ ...inputStyle, marginTop: 6 }}
                      value={customer}
                      onChange={e => setCustomer(e.target.value)}
                      placeholder="Optional customer name"
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 13, fontWeight: 600 }}>Phone Number</label>
                    <input
                      type="tel"
                      style={{ ...inputStyle, marginTop: 6 }}
                      value={customerPhone}
                      onChange={e => setCustomerPhone(e.target.value)}
                      placeholder="Optional phone number"
                    />
                  </div>
                </div>
              )}

              {selectedCustomer && (
                <div style={{
                  padding: 12,
                  borderRadius: 10,
                  background: "#f0fdf4",
                  border: "1px solid #bbf7d0",
                  fontSize: 13
                }}>
                  <strong>{selectedCustomer.name}</strong>
                  <p>Phone: {selectedCustomer.phone || "Not provided"}</p>
                  <p>Membership: {selectedCustomer.membership || "Basic"}</p>
                  <p>Address: {selectedCustomer.address || "Not provided"}</p>
                </div>
              )}
            </div>
          </section>

          <section style={{
            ...cardStyle,
            background: "#f8faff",
            borderColor: "#dbeafe"
          }}>
            <h3 style={sectionTitle}>
              <ScanBarcode size={19} /> Universal Product Search
            </h3>

            <form onSubmit={handleSearchSubmit}>
              <div style={{ position: "relative" }}>
                <Search size={18} style={{
                  position: "absolute",
                  left: 12,
                  top: 13,
                  color: "#64748b"
                }} />
                <input
                  ref={scannerInputRef}
                  value={search}
                  onChange={e => handleSearchChange(e.target.value)}
                  placeholder="Product name, item code, barcode or SKU..."
                  autoComplete="off"
                  style={{ ...inputStyle, paddingLeft: 40 }}
                />
              </div>
            </form>

            <div style={{
              display: "flex",
              gap: 8,
              marginTop: 11,
              flexWrap: "wrap"
            }}>
              {!cameraOpen ? (
                <button
                  type="button"
                  onClick={startCamera}
                  disabled={cameraLoading}
                  style={{
                    ...buttonStyle,
                    background: "#0f766e",
                    color: "#fff",
                    borderColor: "#0f766e"
                  }}
                >
                  <Camera size={16} />
                  {cameraLoading ? "Starting..." : "Open Camera"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  disabled={cameraLoading}
                  style={{
                    ...buttonStyle,
                    background: "#b91c1c",
                    color: "#fff",
                    borderColor: "#b91c1c"
                  }}
                >
                  <CameraOff size={16} /> Stop Camera
                </button>
              )}

              <span style={{ ...buttonStyle, cursor: "default" }}>
                <QrCode size={15} /> Barcode + QR
              </span>
            </div>

            <div
              id={scannerElementId}
              style={{
                display: cameraOpen || cameraLoading ? "block" : "none",
                width: "100%",
                maxWidth: 520,
                marginTop: 14,
                overflow: "hidden",
                borderRadius: 10
              }}
            />

            {cameraMessage && (
              <p style={{ fontSize: 13, color: "#1d4ed8", marginBottom: 0 }}>
                {cameraMessage}
              </p>
            )}

            <p style={{ fontSize: 12, color: "#64748b", marginBottom: 0 }}>
              Manual search mein product select karein. USB/Bluetooth scanner code type karke Enter bhejega.
            </p>
          </section>

          <section style={cardStyle}>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap"
            }}>
              <h3 style={sectionTitle}>
                <Package size={19} /> Inventory Products
              </h3>
              <button type="button" style={buttonStyle} onClick={refreshProducts}>
                <RefreshCw size={14} /> Refresh Stock
              </button>
            </div>

            <div style={{ maxWidth: 180, marginBottom: 13 }}>
              <label style={{ fontSize: 13, fontWeight: 600 }}>
                Quantity for next product
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={quantity}
                onChange={e => setQuantity(e.target.value)}
                style={{ ...inputStyle, marginTop: 6 }}
              />
            </div>

            <button
              type="button"
              className="pos-products-mobile-toggle"
              aria-expanded={productsExpanded}
              onClick={() => setProductsExpanded(open => !open)}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Package size={17} />
                {productsExpanded ? "Hide Products" : `Browse Products (${filtered.length})`}
              </span>
              <ChevronDown
                size={19}
                style={{
                  flexShrink: 0,
                  transition: "transform .25s ease",
                  transform: productsExpanded ? "rotate(180deg)" : "rotate(0deg)"
                }}
              />
            </button>

            <div className={
              "pos-products-content" +
              (productsExpanded ? " is-open" : "")
            }>
              {products.length === 0 ? (
                <p style={{ color: "#64748b" }}>
                  Inventory empty hai. Pehle products add karein.
                </p>
              ) : filtered.length === 0 ? (
                <p style={{ color: "#64748b" }}>No product found.</p>
              ) : (
                <div className="pos-products">
                  {filtered.map(product => {
                    const available =
                      Number(product.quantity || 0) -
                      quantityInCart(product);

                    return (
                      <button
                        type="button"
                        key={product.id || product.code}
                        className="pos-product"
                        disabled={available <= 0}
                        onClick={() => addItem(product)}
                      >
                        <strong style={{
                          display: "block",
                          fontSize: 14,
                          marginBottom: 7,
                          overflowWrap: "anywhere"
                        }}>
                          {product.name}
                        </strong>
                        <span style={{ display: "block", fontSize: 11, color: "#64748b" }}>
                          Code: {product.code}
                        </span>
                        {product.barcode && (
                          <span style={{ display: "block", fontSize: 11, color: "#64748b" }}>
                            Barcode: {product.barcode}
                          </span>
                        )}
                        {product.sku && (
                          <span style={{ display: "block", fontSize: 11, color: "#64748b" }}>
                            SKU: {product.sku}
                          </span>
                        )}
                        <strong style={{
                          display: "block",
                          marginTop: 9,
                          color: "#1d4ed8"
                        }}>
                          Rs. {money(product.sale)}
                        </strong>
                        <span style={{
                          display: "block",
                          fontSize: 12,
                          marginTop: 5,
                          color: available > 0 ? "#15803d" : "#b91c1c"
                        }}>
                          {available > 0
                            ? `Stock: ${available} · Add to Sale`
                            : "Out of Stock"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <section style={cardStyle}>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap"
            }}>
              <h3 style={sectionTitle}>
                <ShoppingCart size={19} /> Sale Cart ({totalQuantity})
              </h3>
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  style={{ ...buttonStyle, color: "#b91c1c" }}
                >
                  <Trash2 size={15} /> Clear Cart
                </button>
              )}
            </div>

            {items.length === 0 ? (
              <div style={{
                textAlign: "center",
                padding: "35px 12px",
                color: "#94a3b8"
              }}>
                <ShoppingCart size={36} />
                <p>Cart is empty</p>
                <span style={{ fontSize: 12 }}>
                  Inventory se product select ya scan karein.
                </span>
              </div>
            ) : (
              items.map(item => (
                <div className="pos-cart-row" key={item.id}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ overflowWrap: "anywhere" }}>
                      {item.name}
                    </strong>
                    <div style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>
                      Code: {item.code}
                    </div>
                    <div style={{ fontSize: 12, marginTop: 4 }}>
                      Rs. {money(item.price)} each
                    </div>
                    <strong style={{
                      display: "block",
                      marginTop: 5,
                      color: "#1d4ed8"
                    }}>
                      Rs. {money(item.price * item.quantity)}
                    </strong>
                  </div>

                  <div className="pos-cart-controls">
                    <button
                      type="button"
                      style={buttonStyle}
                      onClick={() => changeCartQuantity(item.id, -1)}
                      disabled={item.quantity <= 1}
                    >
                      <Minus size={14} />
                    </button>
                    <strong>{item.quantity}</strong>
                    <button
                      type="button"
                      style={buttonStyle}
                      onClick={() => changeCartQuantity(item.id, 1)}
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      type="button"
                      title="Remove item"
                      style={{ ...buttonStyle, color: "#b91c1c" }}
                      onClick={() => removeItem(item.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          <section style={{
            ...cardStyle,
            background: "#f8fafc",
            borderColor: "#cbd5e1"
          }}>
            <h3 style={sectionTitle}>
              <CreditCard size={19} /> Payment Summary
            </h3>

            <div className="pos-stat-grid">
              <div className="pos-stat">
                <span style={{ fontSize: 11, color: "#64748b" }}>Subtotal</span>
                <strong>Rs. {money(subtotal)}</strong>
              </div>
              <div className="pos-stat">
                <span style={{ fontSize: 11, color: "#64748b" }}>Items</span>
                <strong>{totalQuantity}</strong>
              </div>
              <div className="pos-stat">
                <span style={{ fontSize: 11, color: "#64748b" }}>Discount</span>
                <strong>Rs. {money(discountAmount)}</strong>
              </div>
            </div>

            <label style={{
              display: "block",
              marginTop: 15,
              fontSize: 13,
              fontWeight: 650
            }}>
              Discount (Rs.)
            </label>
            <input
              type="number"
              min="0"
              value={discount}
              onChange={e => setDiscount(e.target.value)}
              style={{ ...inputStyle, marginTop: 6 }}
            />

            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, marginTop: 15, alignItems: "end" }}>
              <label style={{ fontSize: 13, fontWeight: 650 }}>Voucher Code<input value={voucherCode} onChange={e => setVoucherCode(e.target.value.toUpperCase())} placeholder="Enter voucher code" style={{ ...inputStyle, marginTop: 6 }} /></label>
              <button type="button" onClick={applyVoucher} style={buttonStyle}>Apply</button>
            </div>
            {appliedVoucher && <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", marginTop: 8, color: "#0f766e", fontSize: 13 }}><span>{appliedVoucher.code} applied · Rs. {money(voucherDiscount)} off</span><button type="button" onClick={removeVoucher} style={{ ...buttonStyle, padding: "6px 9px" }}>Remove</button></div>}
            {voucherMessage && <p role="status" style={{ margin: "7px 0 0", fontSize: 12, color: appliedVoucher ? "#0f766e" : "#b45309" }}>{voucherMessage}</p>}

            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              margin: "16px 0",
              padding: 14,
              borderRadius: 10,
              background: "#172554",
              color: "#fff"
            }}>
              <strong style={{ fontSize: 15 }}>Grand Total</strong>
              <strong style={{ fontSize: 22 }}>Rs. {money(total)}</strong>
            </div>

            {selectedCustomer && <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 9, background: "#ecfeff", color: "#155e75", fontSize: 13 }}><strong>Estimated loyalty points:</strong> {loyaltyPointsEarned} pts <span style={{ color: "#64748b" }}>(1 point per Rs. 100 sale total)</span></div>}

            <label style={{ display: "block", fontSize: 13, fontWeight: 650 }}>
              Payment Received (Rs.)
            </label>
            <input
              type="number"
              min="0"
              value={received}
              onChange={e => setReceived(e.target.value)}
              style={{ ...inputStyle, marginTop: 6 }}
            />

            <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginTop: 14 }}>
              Payment Method
              <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} style={{ ...inputStyle, marginTop: 6 }}>
                <option value="Cash">Cash</option>
                <option value="JazzCash">JazzCash</option>
                <option value="Easypaisa">Easypaisa</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </label>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(2,minmax(0,1fr))",
              gap: 9,
              marginTop: 13
            }}>
              <div className="pos-stat">
                <span style={{ fontSize: 11, color: "#64748b" }}>Remaining Due</span>
                <strong style={{ color: remaining > 0 ? "#b91c1c" : "#15803d" }}>
                  Rs. {money(remaining)}
                </strong>
              </div>
              <div className="pos-stat">
                <span style={{ fontSize: 11, color: "#64748b" }}>Change Return</span>
                <strong style={{ color: "#15803d" }}>
                  Rs. {money(change)}
                </strong>
              </div>
            </div>

            <button
              type="button"
              className="pos-desktop-save"
              onClick={saveSale}
              disabled={!items.length}
              style={{
                width: "100%",
                marginTop: 16,
                padding: 14,
                border: 0,
                borderRadius: 10,
                background: items.length ? "#15803d" : "#94a3b8",
                color: "#fff",
                fontSize: 15,
                fontWeight: 750,
                cursor: items.length ? "pointer" : "not-allowed",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 9
              }}
            >
              <Receipt size={19} /> Save Sale
            </button>

            <p style={{
              fontSize: 11,
              color: "#64748b",
              textAlign: "center",
              marginBottom: 0
            }}>
              Sale save hone par inventory stock update hoga.
            </p>
          </section>

          {scanMessage && (
            <div style={{
              ...cardStyle,
              display: "flex",
              gap: 8,
              alignItems: "flex-start",
              color: "#166534",
              fontSize: 13
            }}>
              <CheckCircle2 size={17} />
              <span>{scanMessage}</span>
            </div>
          )}
        </div>
      </div>

      <div className="pos-mobile-checkout">
        <div className="pos-mobile-checkout-inner">
          <div className="pos-mobile-total">
            <small>Total · {totalQuantity} items</small>
            <strong>Rs. {money(total)}</strong>
            <small>
              {remaining > 0
                ? "Due: Rs. " + money(remaining)
                : "Change: Rs. " + money(change)}
            </small>
          </div>
          <button
            type="button"
            className="pos-mobile-save"
            onClick={saveSale}
            disabled={!items.length}
          >
            <Receipt size={18} /> Save Sale
          </button>
        </div>
      </div>
    </div>
  );
}
