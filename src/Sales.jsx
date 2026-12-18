
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ShoppingCart, Plus, Minus, Trash2, Receipt, Search,
  RefreshCw, UserRound, Camera, CameraOff, ScanBarcode,
  X, Package, CreditCard, Wallet, CheckCircle2, QrCode
} from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";
import { getData, saveData } from "./storage.js";

const normalize = value => String(value || "").toLowerCase().trim();

const money = value =>
  Number(value || 0).toLocaleString("en-PK", {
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

export default function Sales() {
  const [customer, setCustomer] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");

  const [customers, setCustomers] = useState(() =>
    getData("customers", [])
  );

  const [products, setProducts] = useState(() =>
    getData("products", [])
  );

  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [received, setReceived] = useState(0);
  const [items, setItems] = useState([]);
  const [scanInput, setScanInput] = useState("");

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraMessage, setCameraMessage] = useState("");
  const [cameraLoading, setCameraLoading] = useState(false);
  const [scanMessage, setScanMessage] = useState("");

  const scannerRef = useRef(null);
  const scannerElementId = "alsyed-pos-camera-reader";
  const scannerInputRef = useRef(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    return () => {
      const scanner = scannerRef.current;
      if (scanner) {
        scanner.stop().catch(() => {}).finally(() => {
          scanner.clear().catch(() => {});
        });
      }
    };
  }, []);

  const getCustomerId = c => String(c.id ?? c._id ?? "");

  const selectedCustomer = customers.find(
    c => getCustomerId(c) === selectedCustomerId
  );

  function refreshProducts() {
    const latest = getData("products", []);
    setProducts(latest);
    setScanMessage("Inventory stock refreshed.");
  }

  function refreshCustomers() {
    const latest = getData("customers", []);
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
    }
  }

  function findProduct(identifier) {
    const value = normalize(identifier);
    if (!value) return null;

    const latest = getData("products", products);

    return latest.find(p =>
      [p.code, p.barcode, p.sku].some(
        item => normalize(item) === value
      )
    ) || latest.find(p => normalize(p.name) === value);
  }

  function quantityInCart(code) {
    return items
      .filter(item => item.code === code)
      .reduce((sum, item) => sum + item.quantity, 0);
  }

  function addItem(product, requestedQuantity = quantity) {
    const qty = Number(requestedQuantity);
    const latestProducts = getData("products", products);

    const currentProduct = latestProducts.find(
      p => p.code === product.code
    );

    if (!currentProduct) {
      alert("Product Inventory mein nahi mila.");
      return false;
    }

    if (!Number.isInteger(qty) || qty < 1) {
      alert("Valid quantity enter karein.");
      return false;
    }

    const available = Number(currentProduct.quantity || 0);
    const alreadyAdded = quantityInCart(currentProduct.code);

    if (qty + alreadyAdded > available) {
      alert(
        `Available stock sirf ${Math.max(0, available - alreadyAdded)} hai.`
      );
      return false;
    }

    setProducts(latestProducts);

    setItems(old => {
      const existing = old.find(
        item => item.code === currentProduct.code
      );

      if (existing) {
        return old.map(item =>
          item.code === currentProduct.code
            ? { ...item, quantity: item.quantity + qty }
            : item
        );
      }

      return [
        ...old,
        {
          id: Date.now() + Math.random(),
          name: currentProduct.name,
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
    setScanMessage(currentProduct.name + " added to cart.");
    return true;
  }

  function scanAndAdd(value) {
    const product = findProduct(value);

    if (!product) {
      setSearch(value);
      setScanMessage("Product not found: " + value);
      return false;
    }

    const success = addItem(product, 1);

    if (success) {
      setSearch("");
      setScanMessage(product.name + " successfully added.");
    }

    return success;
  }

  function handleScannerSubmit(event) {
    event.preventDefault();

    const value = scanInput.trim();
    if (!value) return;

    scanAndAdd(value);
    setScanInput("");
    scannerInputRef.current?.focus();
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
    } catch (error) {
      // Scanner may already be stopped.
    }

    try {
      scanner.clear();
    } catch (error) {
      // Reader may already be cleared.
    }

    scannerRef.current = null;
    setCameraOpen(false);
    setCameraLoading(false);
    setCameraMessage("Camera scanner stopped.");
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

    if (scannerRef.current) {
      await stopCamera();
    }

    setCameraLoading(true);
    setCameraMessage("Camera start ho raha hai...");

    try {
      const scanner = new Html5Qrcode(scannerElementId);
      scannerRef.current = scanner;

      const config = {
        fps: 10,
        qrbox: (width, height) => {
          const side = Math.floor(Math.min(width, height) * 0.7);
          return { width: side, height: side };
        },
        aspectRatio: 1
      };

      await scanner.start(
        { facingMode: "environment" },
        config,
        decodedText => {
          if (scanLockRef.current) return;

          scanLockRef.current = true;
          const success = scanAndAdd(decodedText);

          setCameraMessage(
            success
              ? "Scanned successfully: " + decodedText
              : "Code mila, lekin product nahi mila: " + decodedText
          );

          setTimeout(() => {
            scanLockRef.current = false;
          }, 1600);
        },
        () => {}
      );

      setCameraOpen(true);
      setCameraMessage("Camera ready. Barcode ya QR code scan karein.");
    } catch (error) {
      const scannerToClear = scannerRef.current;

      try {
        if (scannerToClear) {
          await scannerToClear.stop();
          scannerToClear.clear();
        }
      } catch (cleanupError) {
        // Camera cleanup attempted.
      }

      scannerRef.current = null;
      setCameraOpen(false);
      setCameraMessage(
        "Camera start nahi hua. Permission allow karein aur dobara try karein."
      );
    } finally {
      setCameraLoading(false);
    }
  }

  const filtered = useMemo(() => {
    const term = normalize(search);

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

  const discountAmount = Number(discount || 0);
  const receivedAmount = Number(received || 0);
  const total = Math.max(0, subtotal - discountAmount);
  const remaining = Math.max(0, total - receivedAmount);
  const change = Math.max(0, receivedAmount - total);

  function changeCartQuantity(id, amount) {
    const item = items.find(i => i.id === id);
    if (!item) return;

    const nextQuantity = item.quantity + amount;
    if (nextQuantity < 1) return;

    const latestProducts = getData("products", products);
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

    const latestProducts = getData("products", []);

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
      items: saleItems,
      subtotal,
      discount: discountAmount,
      total,
      cost: Number(
        saleItems.reduce((sum, item) => sum + item.cost, 0).toFixed(2)
      ),
      profit: totalProfit,
      received: receivedAmount,
      remaining,
      change,
      date: now.toLocaleString(),
      createdAt: now.toISOString()
    };

    const updatedProducts = latestProducts.map(product => {
      const sold = items
        .filter(item => item.code === product.code)
        .reduce((sum, item) => sum + item.quantity, 0);

      if (!sold) return product;

      return {
        ...product,
        quantity: Number(product.quantity || 0) - sold
      };
    });

    const oldSales = getData("sales", []);

    const productsSaved = saveData("products", updatedProducts);
    const salesSaved = saveData("sales", [...oldSales, sale]);

    if (!productsSaved || !salesSaved) {
      alert("Sale save karne mein storage error aaya. Dobara check karein.");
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
    setItems([]);
    setDiscount(0);
    setReceived(0);
    setSearch("");
    setQuantity(1);
    setScanInput("");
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

  return (
    <div className="panel" style={{ maxWidth: 1500, margin: "0 auto" }}>
      <style>{`
        .pos-layout { display:grid; grid-template-columns:minmax(0,1.15fr) minmax(340px,.85fr); gap:18px; align-items:start; }
        .pos-products { display:grid; grid-template-columns:repeat(auto-fill,minmax(165px,1fr)); gap:11px; }
        .pos-product { text-align:left; padding:13px; border:1px solid #dbe3ef; border-radius:11px; background:#fff; color:#172554; cursor:pointer; min-width:0; }
        .pos-product:disabled { opacity:.5; cursor:not-allowed; }
        .pos-cart-row { display:flex; justify-content:space-between; align-items:center; gap:12px; padding:13px 0; border-bottom:1px solid #e8edf4; }
        .pos-stat-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:9px; }
        .pos-stat { padding:12px; border:1px solid #e2e8f0; border-radius:10px; background:#f8fafc; min-width:0; }
        .pos-stat strong { display:block; font-size:16px; overflow-wrap:anywhere; }
        .pos-cart-controls { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
        .pos-cart-controls button { min-width:34px; min-height:34px; }
        @media(max-width:900px) { .pos-layout { grid-template-columns:1fr; } }
        @media(max-width:520px) {
          .pos-products { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
          .pos-stat-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .pos-cart-row { align-items:flex-start; flex-direction:column; }
          .pos-cart-controls { width:100%; justify-content:space-between; }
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
            Sales billing, inventory scanning and payment management
          </p>
        </div>
        <button type="button" style={buttonStyle} onClick={refreshProducts}>
          <RefreshCw size={16} /> Refresh Stock
        </button>
      </div>

      <div className="pos-layout">
        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <section style={cardStyle}>
            <h3 style={sectionTitle}>
              <UserRound size={19} /> Customer Details
            </h3>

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
                  {c.phone ? ` - ${c.phone}` : " - No phone"}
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
          </section>

          <section style={{
            ...cardStyle,
            background: "#f8faff",
            borderColor: "#dbeafe"
          }}>
            <h3 style={sectionTitle}>
              <ScanBarcode size={19} /> Barcode & QR Scanner
            </h3>

            <p style={{ fontSize: 13, color: "#64748b", marginTop: -7 }}>
              Camera, USB ya Bluetooth scanner se barcode, QR code, SKU ya item code scan karein.
            </p>

            <form
              onSubmit={handleScannerSubmit}
              style={{
                display: "flex",
                gap: 8,
                flexWrap: "wrap"
              }}
            >
              <input
                ref={scannerInputRef}
                value={scanInput}
                onChange={e => setScanInput(e.target.value)}
                placeholder="Scan code here and press Enter"
                autoComplete="off"
                style={{ ...inputStyle, flex: "1 1 220px" }}
              />
              <button type="submit" style={{
                ...buttonStyle,
                background: "#1d4ed8",
                color: "#fff",
                borderColor: "#1d4ed8"
              }}>
                <Plus size={16} /> Scan & Add
              </button>
            </form>

            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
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
                  {cameraLoading ? "Starting..." : "Start Camera"}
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
              <span style={{
                ...buttonStyle,
                cursor: "default",
                color: "#475569"
              }}>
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
              USB/Bluetooth scanner input field mein code type karke Enter press kar sakta hai.
            </p>
          </section>

          <section style={cardStyle}>
            <h3 style={sectionTitle}>
              <Package size={19} /> Inventory Products
            </h3>

            <div style={{ position: "relative", marginBottom: 12 }}>
              <Search size={17} style={{
                position: "absolute",
                left: 12,
                top: 13,
                color: "#64748b"
              }} />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search name, code, barcode, SKU or category..."
                style={{ ...inputStyle, paddingLeft: 38 }}
              />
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
                    quantityInCart(product.code);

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
                <ShoppingCart size={19} /> Sale Cart ({items.length})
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
                    <strong style={{ display: "block", marginTop: 5, color: "#1d4ed8" }}>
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
                <strong>{items.reduce((sum, item) => sum + item.quantity, 0)}</strong>
              </div>
              <div className="pos-stat">
                <span style={{ fontSize: 11, color: "#64748b" }}>Discount</span>
                <strong>Rs. {money(discountAmount)}</strong>
              </div>
            </div>

            <label style={{ display: "block", marginTop: 15, fontSize: 13, fontWeight: 650 }}>
              Discount (Rs.)
            </label>
            <input
              type="number"
              min="0"
              value={discount}
              onChange={e => setDiscount(e.target.value)}
              style={{ ...inputStyle, marginTop: 6 }}
            />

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
    </div>
  );
}
