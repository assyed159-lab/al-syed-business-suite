
import React, { useEffect, useRef, useState } from "react";
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Receipt,
  Search,
  RefreshCw,
  UserRound,
  Camera,
  CameraOff,
  Mic,
  MicOff,
  ScanBarcode,
  X,
  Volume2
} from "lucide-react";
import { getData, saveData } from "./storage.js";

const speechLanguages = {
  English: "en-US",
  Urdu: "ur-PK",
  "Roman Urdu": "en-PK",
  Chinese: "zh-CN"
};

const normalize = value =>
  String(value || "").toLowerCase().trim();

export default function Sales() {
  const [customer, setCustomer] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");

  const [customers, setCustomers] = useState(
    () => getData("customers", [])
  );

  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [received, setReceived] = useState(0);
  const [items, setItems] = useState([]);

  const [products, setProducts] = useState(
    () => getData("products", [])
  );

  const [scanInput, setScanInput] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraMessage, setCameraMessage] = useState("");
  const [voiceLanguage, setVoiceLanguage] = useState("English");
  const [listening, setListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState(
    "Voice commands ready."
  );

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const detectorRef = useRef(null);
  const cameraTimerRef = useRef(null);
  const lastCameraCodeRef = useRef("");
  const lastCameraTimeRef = useRef(0);
  const recognitionRef = useRef(null);
  const scannerInputRef = useRef(null);
  const listeningRef = useRef(false);

  useEffect(() => {
    return () => {
      stopCamera();
      stopVoice();
    };
  }, []);

  function stopCamera() {
    if (cameraTimerRef.current) {
      clearInterval(cameraTimerRef.current);
      cameraTimerRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    detectorRef.current = null;
    setCameraOpen(false);
  }

  function stopVoice() {
    listeningRef.current = false;

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (error) {
        // Recognition may already be stopped.
      }
    }

    recognitionRef.current = null;
    setListening(false);
  }

  function refreshProducts() {
    setProducts(getData("products", []));
    alert("Inventory stock refreshed.");
  }

  function refreshCustomers() {
    const latestCustomers = getData("customers", []);
    setCustomers(latestCustomers);
    alert(latestCustomers.length + " registered customers loaded.");
  }

  function getCustomerId(c) {
    return String(c.id ?? c._id ?? "");
  }

  const selectedCustomer = customers.find(
    c => getCustomerId(c) === selectedCustomerId
  );

  function handleCustomerChange(value) {
    setSelectedCustomerId(value);

    if (!value) {
      setCustomer("");
      setCustomerPhone("");
      return;
    }

    const found = customers.find(
      c => getCustomerId(c) === value
    );

    if (found) {
      setCustomer(found.name || "");
      setCustomerPhone(found.phone || "");
    }
  }

  function findProduct(identifier) {
    const value = normalize(identifier);

    if (!value) return null;

    const latestProducts = getData("products", products);

    return latestProducts.find(p =>
      [
        p.code,
        p.barcode,
        p.sku
      ].some(identifierValue =>
        normalize(identifierValue) === value
      )
    ) || latestProducts.find(p =>
      normalize(p.name) === value
    );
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

    const available = Number(currentProduct.quantity || 0);
    const alreadyAdded = quantityInCart(currentProduct.code);

    if (!Number.isInteger(qty) || qty < 1) {
      alert("Valid quantity enter karein.");
      return false;
    }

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
    return true;
  }

  function scanAndAdd(value) {
    const product = findProduct(value);

    if (!product) {
      setSearch(value);
      setVoiceMessage("Product not found: " + value);
      return false;
    }

    const success = addItem(product, 1);

    if (success) {
      setSearch("");
      setVoiceMessage(product.name + " added to cart.");
    }

    return success;
  }

  function handleScannerSubmit(e) {
    e.preventDefault();

    const value = scanInput.trim();
    if (!value) return;

    scanAndAdd(value);
    setScanInput("");
    scannerInputRef.current?.focus();
  }

  const filtered = products.filter(p =>
    `${p.name || ""} ${p.code || ""} ${p.barcode || ""} ${p.sku || ""} ${p.category || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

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
    if (!items.length) {
      setVoiceMessage("Cart is already empty.");
      return;
    }

    if (!window.confirm("Clear all products from this sale?")) return;

    setItems([]);
    setVoiceMessage("Cart cleared.");
  }

  function changeQuantityByVoice(product, amount) {
    const cartItem = items.find(
      item => item.code === product.code
    );

    if (!cartItem) {
      setVoiceMessage(product.name + " is not in cart.");
      return;
    }

    changeCartQuantity(cartItem.id, amount);
    setVoiceMessage(
      amount > 0
        ? "Quantity increased for " + product.name
        : "Quantity decreased for " + product.name
    );
  }

  function removeProductByVoice(product) {
    const cartItem = items.find(
      item => item.code === product.code
    );

    if (!cartItem) {
      setVoiceMessage(product.name + " is not in cart.");
      return;
    }

    removeItem(cartItem.id);
    setVoiceMessage(product.name + " removed from cart.");
  }

  function processVoiceCommand(transcript) {
    const spoken = normalize(transcript);
    if (!spoken) return;

    setVoiceMessage("Heard: " + transcript);

    const clearCommands = [
      "clear cart",
      "empty cart",
      "remove all",
      "cart clear",
      "saf cart",
      "cart khali",
      "sab hatao",
      "sab remove karo",
      "清空购物车",
      "清空购物車"
    ];

    if (clearCommands.some(command => spoken.includes(command))) {
      clearCart();
      return;
    }

    const increaseCommands = [
      "increase",
      "add one",
      "plus one",
      "quantity barhao",
      "quantity badhao",
      "ziyada karo",
      "数量增加",
      "增加数量"
    ];

    const decreaseCommands = [
      "decrease",
      "minus one",
      "reduce",
      "quantity kam",
      "kam karo",
      "数量减少",
      "减少数量"
    ];

    const removeCommands = [
      "remove",
      "delete",
      "hatao",
      "nikal do",
      "remove product",
      "删除商品",
      "移除商品"
    ];

    const addCommands = [
      "add",
      "add product",
      "add item",
      "cart mein dalo",
      "cart me dalo",
      "shamil karo",
      "商品添加",
      "添加商品"
    ];

    const product = products.find(p => {
      const name = normalize(p.name);
      const code = normalize(p.code);
      const barcode = normalize(p.barcode);
      const sku = normalize(p.sku);

      return (
        (name && spoken.includes(name)) ||
        (code && spoken.includes(code)) ||
        (barcode && spoken.includes(barcode)) ||
        (sku && spoken.includes(sku))
      );
    });

    if (!product) {
      setVoiceMessage(
        "Product nahi mila. Product name ya code dobara bolain."
      );
      return;
    }

    if (removeCommands.some(command => spoken.includes(command))) {
      removeProductByVoice(product);
      return;
    }

    if (increaseCommands.some(command => spoken.includes(command))) {
      changeQuantityByVoice(product, 1);
      return;
    }

    if (decreaseCommands.some(command => spoken.includes(command))) {
      changeQuantityByVoice(product, -1);
      return;
    }

    if (addCommands.some(command => spoken.includes(command))) {
      addItem(product, 1);
      setVoiceMessage(product.name + " added to cart.");
      return;
    }

    // If the spoken words match a product name or identifier,
    // add one unit by default.
    addItem(product, 1);
    setVoiceMessage(product.name + " added to cart.");
  }

  function startVoice() {
    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceMessage(
        "Voice recognition is not supported in this browser. Try Chrome."
      );
      return;
    }

    stopVoice();

    const recognition = new SpeechRecognition();
    recognition.lang = speechLanguages[voiceLanguage];
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = event => {
      const result = event.results[event.results.length - 1];
      if (result && result.isFinal) {
        processVoiceCommand(result[0].transcript);
      }
    };

    recognition.onerror = event => {
      setVoiceMessage("Voice error: " + event.error);
    };

    recognition.onend = () => {
      if (listeningRef.current) {
        try {
          recognition.start();
        } catch (error) {
          listeningRef.current = false;
          setListening(false);
        }
      } else {
        setListening(false);
      }
    };

    recognitionRef.current = recognition;
    listeningRef.current = true;

    try {
      recognition.start();
      setListening(true);
      setVoiceMessage("Listening in " + voiceLanguage + "...");
    } catch (error) {
      listeningRef.current = false;
      setListening(false);
      setVoiceMessage("Could not start microphone.");
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraMessage(
        "Camera requires HTTPS and a supported browser."
      );
      return;
    }

    if (!("BarcodeDetector" in window)) {
      setCameraMessage(
        "This browser does not support built-in barcode scanning. Use Chrome on a supported device or a USB/Bluetooth scanner."
      );
      return;
    }

    try {
      const supportedFormats =
        await window.BarcodeDetector.getSupportedFormats();

      const preferredFormats = [
        "ean_13",
        "ean_8",
        "upc_a",
        "upc_e",
        "code_128",
        "code_39",
        "qr_code",
        "itf",
        "codabar"
      ];

      const formats = preferredFormats.filter(
        format => supportedFormats.includes(format)
      );

      if (!formats.length) {
        setCameraMessage("No supported barcode formats found.");
        return;
      }

      const detector = new window.BarcodeDetector({ formats });
      detectorRef.current = detector;

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" }
        },
        audio: false
      });

      streamRef.current = stream;
      setCameraOpen(true);
      setCameraMessage("Camera ready. Barcode ko frame mein rakhein.");

      setTimeout(() => {
        if (!videoRef.current || !streamRef.current) return;

        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }, 150);

      cameraTimerRef.current = setInterval(async () => {
        if (!videoRef.current || !detectorRef.current) return;

        if (
          videoRef.current.readyState <
          HTMLMediaElement.HAVE_ENOUGH_DATA
        ) return;

        try {
          const results = await detectorRef.current.detect(
            videoRef.current
          );

          if (results.length) {
            const code = results[0].rawValue;
            const now = Date.now();

            if (
              code &&
              (
                code !== lastCameraCodeRef.current ||
                now - lastCameraTimeRef.current > 1800
              )
            ) {
              lastCameraCodeRef.current = code;
              lastCameraTimeRef.current = now;

              const success = scanAndAdd(code);

              if (success) {
                setCameraMessage("Scanned: " + code);
              } else {
                setCameraMessage("Barcode not found: " + code);
              }
            }
          }
        } catch (error) {
          // Continue camera scanning.
        }
      }, 350);
    } catch (error) {
      stopCamera();
      setCameraMessage(
        "Camera access failed. Please allow camera permission and try again."
      );
    }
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

    if (
      !Number.isFinite(receivedAmount) ||
      receivedAmount < 0
    ) {
      alert("Payment amount valid enter karein.");
      return;
    }

    const latestProducts = getData("products", []);

    for (const item of items) {
      const product = latestProducts.find(
        p => p.code === item.code
      );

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
        subtotal > 0
          ? discountAmount * (gross / subtotal)
          : 0;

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

    saveData("products", updatedProducts);
    saveData("sales", [...oldSales, sale]);

    window.dispatchEvent(new Event("salesUpdated"));

    setProducts(updatedProducts);

    alert(
      "Sale successfully saved!\n" +
      "Invoice: " + sale.id +
      "\nTotal: Rs. " + total.toLocaleString() +
      "\nProfit: Rs. " + totalProfit.toLocaleString() +
      "\nRemaining: Rs. " + remaining.toLocaleString() +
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
  }

  return (
    <div className="panel">
      <h2>
        <ShoppingCart size={22} /> New Sale / POS
      </h2>

      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        flexWrap: "wrap"
      }}>
        <h3>
          <UserRound size={18} /> Customer Details
        </h3>

        <button type="button" onClick={refreshCustomers}>
          <RefreshCw size={16} /> Refresh Customers
        </button>
      </div>

      <label>Select Registered Customer</label>

      <select
        value={selectedCustomerId}
        onChange={e => handleCustomerChange(e.target.value)}
        style={{ width: "100%", marginBottom: 12 }}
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
        <>
          <label>Customer Name (Optional)</label>
          <input
            value={customer}
            onChange={e => setCustomer(e.target.value)}
            placeholder="Customer name or leave blank"
          />

          <label>Phone Number (Optional)</label>
          <input
            type="tel"
            value={customerPhone}
            onChange={e => setCustomerPhone(e.target.value)}
            placeholder="Phone number or leave blank"
          />
        </>
      )}

      {selectedCustomer && (
        <div style={{
          padding: 12,
          marginBottom: 15,
          borderRadius: 8,
          background: "#f0fdf4",
          border: "1px solid #bbf7d0"
        }}>
          <strong>{selectedCustomer.name}</strong>
          <p>Phone: {selectedCustomer.phone || "Not provided"}</p>
          <p>Membership: {selectedCustomer.membership || "Basic"}</p>
          <p>Address: {selectedCustomer.address || "Not provided"}</p>
        </div>
      )}

      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 10,
        flexWrap: "wrap"
      }}>
        <h3>Inventory Product List</h3>
        <button type="button" onClick={refreshProducts}>
          <RefreshCw size={16} /> Refresh Stock
        </button>
      </div>

      <section style={{
        border: "1px solid #ddd6fe",
        borderRadius: 12,
        padding: 16,
        marginBottom: 18,
        background: "#faf5ff"
      }}>
        <h3><ScanBarcode size={19} /> Barcode Scanner</h3>

        <p style={{ color: "#64748b" }}>
          Camera, USB ya Bluetooth scanner se Item Code, Barcode ya SKU scan karein.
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
            placeholder="Scan barcode / SKU / item code and press Enter"
            autoComplete="off"
            style={{ flex: 1, minWidth: 220 }}
          />

          <button type="submit">
            <Plus size={16} /> Scan & Add
          </button>
        </form>

        <div style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          marginTop: 12
        }}>
          {!cameraOpen ? (
            <button type="button" onClick={startCamera}>
              <Camera size={17} /> Start Camera Scanner
            </button>
          ) : (
            <button type="button" onClick={stopCamera}>
              <CameraOff size={17} /> Stop Camera
            </button>
          )}
        </div>

        {cameraOpen && (
          <div style={{ marginTop: 12 }}>
            <video
              ref={videoRef}
              muted
              playsInline
              autoPlay
              style={{
                width: "100%",
                maxWidth: 480,
                borderRadius: 10,
                background: "#111"
              }}
            />
          </div>
        )}

        {cameraMessage && (
          <p style={{ color: "#6d28d9" }}>{cameraMessage}</p>
        )}

        <p style={{ fontSize: 13, color: "#64748b" }}>
          USB/Bluetooth scanners that type into the input field are supported.
          Scan karne ke baad scanner ka Enter key product add karega.
        </p>
      </section>

      <section style={{
        border: "1px solid #bfdbfe",
        borderRadius: 12,
        padding: 16,
        marginBottom: 18,
        background: "#eff6ff"
      }}>
        <h3><Mic size={19} /> Voice Commands</h3>

        <label>Voice Language</label>
        <select
          value={voiceLanguage}
          onChange={e => {
            setVoiceLanguage(e.target.value);
            if (listening) stopVoice();
          }}
          style={{ width: "100%", marginBottom: 12 }}
        >
          {Object.keys(speechLanguages).map(language => (
            <option key={language} value={language}>
              {language}
            </option>
          ))}
        </select>

        {!listening ? (
          <button type="button" onClick={startVoice}>
            <Mic size={17} /> Start Voice Commands
          </button>
        ) : (
          <button type="button" onClick={stopVoice}>
            <MicOff size={17} /> Stop Listening
          </button>
        )}

        <p style={{ marginBottom: 5 }}>
          <Volume2 size={16} /> {voiceMessage}
        </p>

        <div style={{
          fontSize: 13,
          color: "#475569",
          lineHeight: 1.7
        }}>
          <strong>Examples:</strong>
          <ul>
            <li>English: "Add MODS LOTION"</li>
            <li>English: "Increase MODS LOTION"</li>
            <li>English: "Decrease MODS LOTION"</li>
            <li>English: "Remove MODS LOTION"</li>
            <li>English: "Clear cart"</li>
            <li>Roman Urdu: "MODS LOTION add karo"</li>
            <li>Roman Urdu: "MODS LOTION hatao"</li>
            <li>Urdu: "کارٹ خالی کرو"</li>
            <li>Chinese: "清空购物车"</li>
          </ul>
          <p>
            Voice recognition product name ya identifier ko pehchanne ki koshish karegi.
            Commands ki accuracy browser aur selected language par depend karti hai.
          </p>
        </div>
      </section>

      <div style={{ position: "relative", marginBottom: 15 }}>
        <Search size={18} style={{
          position: "absolute",
          left: 12,
          top: 13
        }} />

        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search name, item code, barcode or SKU..."
          style={{
            paddingLeft: 38,
            width: "100%",
            boxSizing: "border-box"
          }}
        />
      </div>

      <label>Quantity for next product</label>
      <input
        type="number"
        min="1"
        step="1"
        value={quantity}
        onChange={e => setQuantity(e.target.value)}
      />

      {products.length === 0 ? (
        <p>Inventory empty hai. Pehle Inventory mein products add karein.</p>
      ) : (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))",
          gap: 12,
          margin: "16px 0"
        }}>
          {filtered.map(product => {
            const available =
              Number(product.quantity || 0) -
              quantityInCart(product.code);

            return (
              <button
                type="button"
                key={product.id || product.code}
                disabled={available <= 0}
                onClick={() => addItem(product)}
                style={{
                  display: "block",
                  padding: 16,
                  border: "1px solid #d5dbea",
                  borderRadius: 10,
                  background: available > 0 ? "#fff" : "#eeeeee",
                  color: "#172554",
                  textAlign: "left",
                  cursor: available > 0 ? "pointer" : "not-allowed",
                  opacity: available > 0 ? 1 : 0.6
                }}
              >
                <strong>{product.name}</strong>
                <p>Item Code: {product.code}</p>
                {product.barcode && <p>Barcode: {product.barcode}</p>}
                {product.sku && <p>SKU: {product.sku}</p>}
                <p>
                  Price: Rs. {Number(product.sale || 0).toLocaleString()}
                </p>
                <p>Available Stock: {available}</p>
                <strong>
                  {available > 0 ? (
                    <><Plus size={15} /> Add to Sale</>
                  ) : (
                    "Out of Stock"
                  )}
                </strong>
              </button>
            );
          })}
        </div>
      )}

      {products.length > 0 && filtered.length === 0 && (
        <p>No product found.</p>
      )}

      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 10
      }}>
        <h3>Sale Items</h3>
        {items.length > 0 && (
          <button type="button" onClick={clearCart}>
            <Trash2 size={16} /> Clear Cart
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p>No products added yet.</p>
      ) : (
        items.map(item => (
          <div
            key={item.id}
            className="sale-item"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap"
            }}
          >
            <span>
              <strong>{item.name}</strong>
              <br />
              Item Code: {item.code}
              {item.barcode && <><br />Barcode: {item.barcode}</>}
              {item.sku && <><br />SKU: {item.sku}</>}
              <br />
              Rs. {item.price.toLocaleString()} each
            </span>

            <div style={{
              display: "flex",
              alignItems: "center",
              gap: 8
            }}>
              <button
                type="button"
                onClick={() => changeCartQuantity(item.id, -1)}
                disabled={item.quantity <= 1}
              >
                <Minus size={15} />
              </button>

              <strong>{item.quantity}</strong>

              <button
                type="button"
                onClick={() => changeCartQuantity(item.id, 1)}
              >
                <Plus size={15} />
              </button>

              <strong>
                Rs. {(item.price * item.quantity).toLocaleString()}
              </strong>

              <button
                type="button"
                onClick={() => removeItem(item.id)}
                title="Remove item"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))
      )}

      <div className="sales-summary">
        <p>Subtotal: Rs. {subtotal.toLocaleString()}</p>

        <label>Discount (Rs.)</label>
        <input
          type="number"
          min="0"
          value={discount}
          onChange={e => setDiscount(e.target.value)}
        />

        <h3>Total: Rs. {total.toLocaleString()}</h3>

        <label>Payment Received (Rs.)</label>
        <input
          type="number"
          min="0"
          value={received}
          onChange={e => setReceived(e.target.value)}
        />

        <p>Remaining: Rs. {remaining.toLocaleString()}</p>
        <p>Change: Rs. {change.toLocaleString()}</p>

        <button type="button" onClick={saveSale}>
          <Receipt size={18} /> Save Sale
        </button>
      </div>
    </div>
  );
}
