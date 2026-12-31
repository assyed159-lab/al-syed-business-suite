
import React, { useEffect, useMemo, useRef, useState } from "react";
import ClassicSales from "./SalesClassic.jsx";
import { canSwitchPosDesign, readPosDesign, writePosDesign } from "./posDesignUtils.js";
import {
  ShoppingCart, Plus, Minus, Trash2, Receipt, Search, Download,
  RefreshCw, UserRound, Camera, CameraOff, ScanBarcode,
  Package, CreditCard, CheckCircle2, QrCode, ChevronDown
} from "lucide-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { getCloudBranchProducts, getCloudBranchCustomers, getCloudBranchVouchers, getCloudBusinessSettings, getCloudSessionContext, commitPosSale, commitOfflinePosSale, createCloudIdempotencyKey } from "./supabase.js";
import { calculateLoyaltyPoints } from "./loyaltyUtils.js";
import { evaluateVoucher, getLocalDateKey } from "./voucherValidationUtils.js";
import { normalizePosPaymentMethod, parsePosQuantity } from "./posQuantityUtils.js";
import { calculatePosTaxTotals, calculateSplitTender } from "./posTaxSplitTenderUtils.js";
import { enqueueOfflineSale, listOfflineSales, updateOfflineSaleStatus } from "./offlinePosStorage.js";
import { syncOfflinePosOutbox } from "./offlinePosSync.js";
import { calculateOfflinePosQuote, isOfflinePosCheckoutEnabled } from "./offlinePosUtils.js";
import { cacheVerifiedOfflinePosSnapshot, loadVerifiedOfflinePosSnapshot } from "./offlinePosSnapshotSync.js";
import { createOfflineRecoveryExport } from "./offlineRecoveryExport.js";
import { createPosCheckoutSnapshot, persistPosCheckoutSnapshot, restorePosCheckoutSnapshot, clearPosCheckoutSnapshot } from "./posCheckoutRetryUtils.js";
import { playPosFeedbackBeep, primePosFeedbackAudio } from "./posFeedbackSound.js";
import { getPosCameraDecoderConfig } from "./posCameraConfig.js";
import { isMobileScannerDevice } from "./scannerDevice.js";

const OFFLINE_POS_CHECKOUT_ENABLED = isOfflinePosCheckoutEnabled(import.meta.env?.VITE_OFFLINE_POS_CHECKOUT_ENABLED);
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

function ScreenshotSales({ branchId = "", branchIsDefault = false, canDiscount = false, onCartStateChange = () => {} }) {
  const cameraScanningSupported = isMobileScannerDevice();
  // Unlock browser audio synchronously from real POS interaction events.
  // Barcode scanners commonly send keyboard events; camera scans need audio
  // primed before their asynchronous decode callback runs.
  useEffect(() => {
    const unlockAudio = event => {
      if (event && event.isTrusted === false) return;
      primePosFeedbackAudio();
    };
    document.addEventListener("pointerdown", unlockAudio, true);
    document.addEventListener("keydown", unlockAudio, true);
    return () => {
      document.removeEventListener("pointerdown", unlockAudio, true);
      document.removeEventListener("keydown", unlockAudio, true);
    };
  }, []);

  const [customer, setCustomer] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerExpanded, setCustomerExpanded] = useState(false);
  const [productsExpanded, setProductsExpanded] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [cloudVouchers, setCloudVouchers] = useState([]);
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [savingSale, setSavingSale] = useState(false);
  const [checkoutRetryPending, setCheckoutRetryPending] = useState(false);
  const idempotencyKeyRef = useRef(null);
  const pendingCheckoutRef = useRef(null);
  const pendingCheckoutOwnerRef = useRef(null);
  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [received, setReceived] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [businessTaxSettings, setBusinessTaxSettings] = useState({ taxEnabled: false, taxRate: 0, taxLabel: "Tax", taxMode: "exclusive" });
  const [businessTaxSettingsVerified, setBusinessTaxSettingsVerified] = useState(false);
  const [splitTenderEnabled, setSplitTenderEnabled] = useState(false);
  const [splitPayments, setSplitPayments] = useState([{ id: "split-1", method: "cash", amount: "" }, { id: "split-2", method: "jazzcash", amount: "" }]);
  const [splitCashReceived, setSplitCashReceived] = useState("");
  const [offlineSplitTenderEnabled, setOfflineSplitTenderEnabled] = useState(false);
  const [offlineSplitTenderRows, setOfflineSplitTenderRows] = useState([
    { id: "offline-cash", method: "cash", amount: "" },
    { id: "offline-jazzcash", method: "jazzcash", amount: "" }
  ]);
  const [offlineSplitCashReceived, setOfflineSplitCashReceived] = useState("0");
  const [voucherCode, setVoucherCode] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherMessage, setVoucherMessage] = useState("");
  const [items, setItems] = useState([]);

  useEffect(() => { onCartStateChange(items.length); }, [items.length, onCartStateChange]);
  useEffect(() => {
    let active = true;
    const loadTaxSettings = () => {
      const requestId = ++taxSettingsLoadSequence.current;
      getCloudBusinessSettings()
        .then(settings => {
          if (!active || requestId !== taxSettingsLoadSequence.current) return;
          setBusinessTaxSettings({
            taxEnabled: settings?.taxEnabled === true,
            taxRate: Number(settings?.taxRate || 0),
            taxLabel: String(settings?.taxLabel || "Tax"),
            taxMode: settings?.taxMode === "inclusive" ? "inclusive" : "exclusive"
          });
          setBusinessTaxSettingsVerified(true);
        })
        .catch(error => {
          if (!active || requestId !== taxSettingsLoadSequence.current) return;
          console.warn("POS tax settings could not be loaded; offline checkout will fail closed:", error);
          setBusinessTaxSettings({ taxEnabled: false, taxRate: 0, taxLabel: "Tax", taxMode: "exclusive" });
          setBusinessTaxSettingsVerified(false);
        });
    };
    loadTaxSettings();
    window.addEventListener("businessSettingsUpdated", loadTaxSettings);
    return () => {
      active = false;
      taxSettingsLoadSequence.current += 1;
      window.removeEventListener("businessSettingsUpdated", loadTaxSettings);
    };
  }, [branchId, branchIsDefault]);


  const [cartQuantityDrafts, setCartQuantityDrafts] = useState({});
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraMessage, setCameraMessage] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const [offlineRecoverySales, setOfflineRecoverySales] = useState([]);
  const [offlineRecoveryStatus, setOfflineRecoveryStatus] = useState("loading");
  const productLoadSequence = useRef(0);
  const customerLoadSequence = useRef(0);
  const taxSettingsLoadSequence = useRef(0);

  const scannerRef = useRef(null);
  const scannerInputRef = useRef(null);
  const scanLockRef = useRef(false);
  const scannerElementId = "alsyed-pos-camera-reader";
  const searchTimerRef = useRef(null);
  const lastScanRef = useRef({ value: "", time: 0, lastSeenAt: 0 });
  const offlineSyncInFlightRef = useRef(false);
  const offlineEnqueueInFlightRef = useRef(false);
  const activeBranchIdRef = useRef(branchId);
  activeBranchIdRef.current = branchId;

  async function syncPendingOfflineSales({ refreshCatalog = false } = {}) {
    if (!OFFLINE_POS_CHECKOUT_ENABLED || offlineSyncInFlightRef.current) return null;
    const session = getCloudSessionContext();
    if (!navigator.onLine || !session.online || !session.businessId || !session.userId || !branchId) return null;
    offlineSyncInFlightRef.current = true;
    try {
      const expectedContext = { businessId: session.businessId, branchId, userId: session.userId };
      const summary = await syncOfflinePosOutbox({
        expectedContext,
        getCurrentContext: () => {
          const current = getCloudSessionContext();
          return { ...current, branchId: activeBranchIdRef.current, online: navigator.onLine === true && current.online === true };
        },
        isOnline: navigator.onLine === true,
        listSales: listOfflineSales,
        updateSaleStatus: updateOfflineSaleStatus,
        commitSale: commitOfflinePosSale
      });
      const currentAfterReplay = getCloudSessionContext();
      if (activeBranchIdRef.current !== branchId || currentAfterReplay.businessId !== session.businessId || currentAfterReplay.userId !== session.userId) return summary;
      const rows = await listOfflineSales({ ...expectedContext, statuses: ["pending", "syncing", "conflict"] });
      setOfflineRecoverySales(rows);
      setOfflineRecoveryStatus("ready");
      if (summary.synced > 0 || refreshCatalog) {
        const [cloudProducts, cloudCustomers, vouchers, settings] = await Promise.all([
          getCloudBranchProducts(branchId),
          getCloudBranchCustomers(branchId),
          getCloudBranchVouchers(branchId),
          getCloudBusinessSettings().catch(error => {
            console.warn("POS tax settings refresh after offline replay failed:", error);
            return null;
          })
        ]);
        const current = getCloudSessionContext();
        if (activeBranchIdRef.current === branchId && current.businessId === session.businessId && current.userId === session.userId && navigator.onLine) {
          const posTaxSettings = settings ? {
            enabled: settings.taxEnabled === true,
            rate: Number(settings.taxRate || 0),
            label: String(settings.taxLabel || "Tax"),
            mode: settings.taxMode === "inclusive" ? "inclusive" : "exclusive"
          } : businessTaxSettingsVerified ? {
            enabled: businessTaxSettings.taxEnabled === true,
            rate: Number(businessTaxSettings.taxRate || 0),
            label: String(businessTaxSettings.taxLabel || "Tax"),
            mode: businessTaxSettings.taxMode === "inclusive" ? "inclusive" : "exclusive"
          } : null;
          setProducts(cloudProducts);
          setCustomers(cloudCustomers);
          setCloudVouchers(vouchers);
          if (settings) {
            setBusinessTaxSettings({
              taxEnabled: posTaxSettings.enabled,
              taxRate: posTaxSettings.rate,
              taxLabel: posTaxSettings.label,
              taxMode: posTaxSettings.mode
            });
            setBusinessTaxSettingsVerified(true);
          }
          setCloudStatus("ready");
          await cacheVerifiedOfflinePosSnapshot({
            expectedContext: session,
            currentContext: current,
            branchId,
            products: cloudProducts,
            customers: cloudCustomers,
            posTaxSettings
          });
        }
      }
      if (summary.synced > 0) {
        window.dispatchEvent(new Event("salesUpdated"));
        setScanMessage(summary.synced + " offline sale(s) cloud mein confirm ho gayi hain.");
      } else if (summary.conflicts > 0) {
        setScanMessage(summary.conflicts + " offline sale(s) ko review chahiye. Conflict record delete nahi hua.");
      } else if (summary.retryable > 0) {
        setScanMessage("Internet request temporary fail hui. Offline sales queue mein safe hain; reconnect par retry hoga.");
      }
      return summary;
    } catch (error) {
      console.warn("Offline POS replay paused:", error);
      setScanMessage(error?.message || "Offline sales sync abhi complete nahi hui.");
      return null;
    } finally {
      offlineSyncInFlightRef.current = false;
    }
  }

  useEffect(() => {
    let active = true;
    const handleOnline = () => {
      if (active) {
        setSplitTenderEnabled(false);
        setOfflineSplitTenderEnabled(false);
        syncPendingOfflineSales({ refreshCatalog: true });
      }
    };
    const handleOffline = () => { setSplitTenderEnabled(false); setCloudStatus(current => current === "ready" ? "offline-ready" : current); };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    if (cloudStatus === "ready") syncPendingOfflineSales();
    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [branchId, branchIsDefault, cloudStatus]);

  useEffect(() => {
    let active = true;
    const productRequestId = ++productLoadSequence.current;
    const customerRequestId = ++customerLoadSequence.current;
    setCloudStatus("loading");
    setProducts([]);
    setCustomers([]);
    setCloudVouchers([]);
    setItems([]);
    setCustomer("");
    setCustomerPhone("");
    setSelectedCustomerId("");
    setVoucherCode("");
    setAppliedVoucher(null);
    setVoucherMessage("");
    (async () => {
      // Keep the original identity in the outer async scope so the offline
      // fallback can compare it after cloud loading fails.
      const session = getCloudSessionContext();
      try {
        const restoredCheckout = restorePosCheckoutSnapshot(window.sessionStorage, session);
        if (restoredCheckout) {
          pendingCheckoutRef.current = restoredCheckout;
          pendingCheckoutOwnerRef.current = { businessId: String(session.businessId), userId: String(session.userId) };
          idempotencyKeyRef.current = restoredCheckout.idempotencyKey;
          setCheckoutRetryPending(true);
          setScanMessage("Pichla checkout confirmation pending hai. Original request restore kar di gayi hai; duplicate sale se bachne ke liye pehle retry karein.");
        }
        if (!session.online) {
          throw new Error("POS checkout ke liye active internet aur Supabase login zaroori hai. Local checkout band hai taa-ke stock mismatch na ho.");
        }
        if (!branchId) throw new Error("Pehle active business branch select karein.");
        const [cloudProducts, cloudCustomers, vouchers, cloudSettings] = await Promise.all([
          getCloudBranchProducts(branchId),
          getCloudBranchCustomers(branchId),
          getCloudBranchVouchers(branchId),
          getCloudBusinessSettings().catch(error => {
            console.warn("POS tax snapshot could not be refreshed:", error);
            return null;
          })
        ]);
        if (!active) return;
        const verifiedTaxSettings = cloudSettings ? {
          enabled: cloudSettings.taxEnabled === true,
          rate: Number(cloudSettings.taxRate || 0),
          label: String(cloudSettings.taxLabel || "Tax"),
          mode: cloudSettings.taxMode === "inclusive" ? "inclusive" : "exclusive"
        } : null;
        if (verifiedTaxSettings) {
          setBusinessTaxSettings({
            taxEnabled: verifiedTaxSettings.enabled,
            taxRate: verifiedTaxSettings.rate,
            taxLabel: verifiedTaxSettings.label,
            taxMode: verifiedTaxSettings.mode
          });
          setBusinessTaxSettingsVerified(true);
        } else {
          setBusinessTaxSettingsVerified(false);
        }
        if (productRequestId === productLoadSequence.current && customerRequestId === customerLoadSequence.current) {
          try {
            const currentSession = getCloudSessionContext();
          await cacheVerifiedOfflinePosSnapshot({
            expectedContext: session,
            currentContext: currentSession,
            branchId,
            products: cloudProducts,
            customers: cloudCustomers,
              posTaxSettings: verifiedTaxSettings
            });
          } catch (cacheError) {
            // Snapshot caching is best-effort; it must never block online checkout.
            console.warn("Verified offline POS snapshot could not be cached:", cacheError);
          }
        }
        if (!active) return;
        if (productRequestId === productLoadSequence.current) setProducts(cloudProducts);
        if (customerRequestId === customerLoadSequence.current) setCustomers(cloudCustomers);
        setCloudVouchers(vouchers);
        setCloudStatus("ready");
      } catch (error) {
        if (!active) return;
        if (navigator.onLine === false && branchId) {
          try {
            const currentSession = getCloudSessionContext();
            const snapshot = await loadVerifiedOfflinePosSnapshot({
              expectedContext: session,
              currentContext: currentSession,
              branchId,
              networkOnline: navigator.onLine
            });
            if (!active) return;
            if (snapshot) {
              if (productRequestId === productLoadSequence.current) setProducts(snapshot.products);
              if (customerRequestId === customerLoadSequence.current) setCustomers(snapshot.customers);
              setCloudVouchers([]);
              if (snapshot.posTaxSettings && typeof snapshot.posTaxSettings.enabled === "boolean") {
                setBusinessTaxSettings({
                  taxEnabled: snapshot.posTaxSettings.enabled,
                  taxRate: Number(snapshot.posTaxSettings.rate),
                  taxLabel: String(snapshot.posTaxSettings.label || "Tax"),
                  taxMode: snapshot.posTaxSettings.mode === "inclusive" ? "inclusive" : "exclusive"
                });
                setBusinessTaxSettingsVerified(true);
              } else {
                setBusinessTaxSettingsVerified(false);
              }
              setCloudStatus("offline-ready");
              setScanMessage(
                "Cached catalogue from " + new Date(snapshot.cachedAt).toLocaleString("en-PK") + ". " +
                (OFFLINE_POS_CHECKOUT_ENABLED
                  ? "Offline sale queue is available; cloud invoice and stock confirmation will happen after reconnect."
                  : "Offline checkout is disabled; reconnect before saving a sale.")
              );
              return;
            }
          } catch (snapshotError) {
            console.warn("Fresh offline POS snapshot could not be loaded:", snapshotError);
          }
        }
        setCloudStatus("error");
        setScanMessage(error?.message || "Cloud POS data load nahi ho saka.");
      }
    })();

    return () => {
      active = false;
      productLoadSequence.current += 1;
      customerLoadSequence.current += 1;
    };
  }, [branchId, branchIsDefault]);

  useEffect(() => {
    if (!businessTaxSettingsVerified || cloudStatus !== "ready" || !branchId || !Array.isArray(products) || products.length === 0) return;
    const session = getCloudSessionContext();
    if (!session.online || !session.businessId || !session.userId) return;
    const posTaxSettings = {
      enabled: businessTaxSettings.taxEnabled === true,
      rate: Number(businessTaxSettings.taxRate || 0),
      label: String(businessTaxSettings.taxLabel || "Tax"),
      mode: businessTaxSettings.taxMode === "inclusive" ? "inclusive" : "exclusive"
    };
    cacheVerifiedOfflinePosSnapshot({
      expectedContext: session,
      currentContext: getCloudSessionContext(),
      branchId,
      products,
      customers,
      posTaxSettings
    }).catch(error => console.warn("Updated POS tax settings could not be cached for offline use:", error));
  }, [businessTaxSettings, businessTaxSettingsVerified, cloudStatus, branchId, products, customers]);

  useEffect(() => {
    let active = true;
    const session = getCloudSessionContext();
    if (!branchId || !session.businessId || !session.userId) {
      setOfflineRecoverySales([]);
      setOfflineRecoveryStatus("unavailable");
      return () => { active = false; };
    }
    setOfflineRecoveryStatus("loading");
    listOfflineSales({ businessId: session.businessId, branchId, userId: session.userId, statuses: ["pending", "syncing", "conflict"] })
      .then(rows => {
        if (!active) return;
        setOfflineRecoverySales(Array.isArray(rows) ? rows : []);
        setOfflineRecoveryStatus("ready");
      })
      .catch(error => {
        if (!active) return;
        console.warn("Offline sale recovery list could not be loaded:", error);
        setOfflineRecoverySales([]);
        setOfflineRecoveryStatus("error");
      });
    return () => { active = false; };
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

  async function refreshProducts() {
    const requestId = ++productLoadSequence.current;
    if (!branchId) return false;
    try {
      const latest = await getCloudBranchProducts(branchId);
      if (requestId !== productLoadSequence.current) return false;
      setProducts(latest);
      setCloudStatus("ready");
      setScanMessage("Cloud inventory refreshed.");
      return true;
    } catch (error) {
      if (requestId !== productLoadSequence.current) return false;
      setCloudStatus("error");
      setScanMessage(error?.message || "Cloud inventory refresh failed.");
      return false;
    }
  }

  async function refreshCustomers() {
    const requestId = ++customerLoadSequence.current;
    if (!branchId) return false;
    try {
      const latest = await getCloudBranchCustomers(branchId);
      if (requestId !== customerLoadSequence.current) return false;
      setCustomers(latest);
      setScanMessage(latest.length + " cloud customers loaded.");
      return true;
    } catch (error) {
      if (requestId !== customerLoadSequence.current) return false;
      setScanMessage(error?.message || "Cloud customers refresh failed.");
      return false;
    }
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

    const latest = products;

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

  function addItem(product, requestedQuantity = quantity, playFeedback = true) {
    const qty = parsePosQuantity(requestedQuantity);
    const latestProducts = products;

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

    if (qty === null) {
      alert("Quantity 0.001 se 999999 tak ho sakti hai aur maximum 3 decimal places honi chahiye.");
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
    if (playFeedback) playPosFeedbackBeep();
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
    const now = Date.now();
    const previous = lastScanRef.current;

    // Treat continuous detections in adjacent frames as one scan. A second
    // presentation is accepted after the code has left the camera view.
    if (previous.value === decodedText) {
      // The same code is still visible; wait until a no-code frame clears it.
      lastScanRef.current = { ...previous, lastSeenAt: now };
      return;
    }

    if (scanLockRef.current) return;
    lastScanRef.current = { value: decodedText, time: now, lastSeenAt: now };
    scanLockRef.current = true;
    const product = findProduct(decodedText);

    if (product) {
      // Use the same proven success path as manual/barcode-keyboard adds so
      // a recognized product gets exactly one POS confirmation beep.
      addItem(product, 1);
      setCameraMessage("Scanned: " + product.name);
    } else {
      // A decoded but unknown code still gets one confirmation beep.
      playPosFeedbackBeep();
      setSearch(decodedText);
      setCameraMessage("Code mila, product Inventory mein nahi mila: " + decodedText);
    }

    setTimeout(() => {
      scanLockRef.current = false;
    }, 500);
  }

  async function startCamera() {
    if (!isMobileScannerDevice()) return;
    // Keep the existing mobile audio behavior; unlock audio from the user's
    // camera-button gesture for browsers that require it.
    const audioUnlock = primePosFeedbackAudio();
    if (audioUnlock && typeof audioUnlock.then === "function") await audioUnlock;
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

      const isMobileCamera = true;
      const cameraConfig = { facingMode: "environment" };
      const allScannerFormats = [
        Html5QrcodeSupportedFormats.QR_CODE,
        Html5QrcodeSupportedFormats.AZTEC,
        Html5QrcodeSupportedFormats.CODABAR,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.CODE_93,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.DATA_MATRIX,
        Html5QrcodeSupportedFormats.ITF,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.PDF_417,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E
      ];
      const decoderConfig = getPosCameraDecoderConfig({
        isMobileCamera,
        supportedFormats: allScannerFormats
      });
      const scanner = new Html5Qrcode(scannerElementId, {
        verbose: false,
        // Keep the working mobile decoder; desktop always uses ZXing.
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: decoderConfig.useBarCodeDetectorIfSupported
        },
        formatsToSupport: decoderConfig.formatsToSupport
      });
      scannerRef.current = scanner;

      await scanner.start(
        cameraConfig,
        {
          fps: 10,
          disableFlip: false
          // No qrbox: decode the full camera frame so labels near the edges
          // are not silently cropped out of the scan area.
        },
        handleCameraResult,
        () => {
          // Clear the duplicate guard only after the previous code leaves view.
          const last = lastScanRef.current;
          if (last.value && Date.now() - last.lastSeenAt > 650) {
            lastScanRef.current = { value: "", time: 0, lastSeenAt: 0 };
          }
        }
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
        "Camera start nahi hua: " + (error?.message || String(error)) +
        ". Permission allow karein aur dobara try karein."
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

  const manualDiscountAmount = Number(discount || 0);
  const rawSubtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const voucherBase = Math.max(0, rawSubtotal - manualDiscountAmount);
  const voucherDiscount = appliedVoucher ? Math.min(voucherBase, appliedVoucher.type === "percent" ? voucherBase * Number(appliedVoucher.value || 0) / 100 : Number(appliedVoucher.value || 0)) : 0;
  const discountAmount = manualDiscountAmount + voucherDiscount;
  const receivedAmount = Number(received || 0);
  const taxTotals = calculatePosTaxTotals({
    subtotal: rawSubtotal,
    discount: discountAmount,
    enabled: businessTaxSettings.taxEnabled,
    rate: businessTaxSettings.taxRate,
    label: businessTaxSettings.taxLabel,
    mode: businessTaxSettings.taxMode
  });
  const subtotal = taxTotals.subtotal;
  const total = taxTotals.total;
  const activePaymentAllocations = splitTenderEnabled
    ? splitPayments.map(entry => ({ method: entry.method, amount: Number(entry.amount || 0) })).filter(entry => entry.amount > 0)
    : receivedAmount > 0
      ? [{ method: normalizePosPaymentMethod(paymentMethod), amount: Math.min(receivedAmount, total) }]
      : [];
  const splitCashApplied = activePaymentAllocations.filter(entry => entry.method === "cash").reduce((sum, entry) => sum + entry.amount, 0);
  const physicalCashReceived = splitTenderEnabled
    ? (splitCashApplied === 0 ? 0 : String(splitCashReceived).trim() === "" ? splitCashApplied : Number(splitCashReceived))
    : paymentMethod === "Cash" ? receivedAmount : 0;
  let tenderTotals;
  try {
    tenderTotals = calculateSplitTender({ total, allocations: activePaymentAllocations, cashReceived: physicalCashReceived });
  } catch (error) {
    tenderTotals = { allocations: activePaymentAllocations, applied: 0, remaining: total, change: 0, cashReceived: physicalCashReceived, error: error?.message || "Payment allocation invalid." };
  }
  const remaining = tenderTotals.remaining;
  const change = tenderTotals.change;
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const loyaltyPointsEarned = calculateLoyaltyPoints(taxTotals.taxableBase, selectedCustomer?.id ?? selectedCustomer?._id);
  const offlineSplitTenderSummary = (() => {
    if (!offlineSplitTenderEnabled) return null;
    try {
      return calculateSplitTender({
        total,
        allocations: offlineSplitTenderRows
          .filter(row => String(row.amount).trim() !== "")
          .map(row => ({ method: row.method, amount: Number(row.amount) })),
        cashReceived: Number(offlineSplitCashReceived || 0)
      });
    } catch {
      return null;
    }
  })();
  const displayedRemaining = offlineSplitTenderEnabled && offlineSplitTenderSummary ? offlineSplitTenderSummary.remaining : remaining;
  const displayedChange = offlineSplitTenderEnabled && offlineSplitTenderSummary ? offlineSplitTenderSummary.change : change;

  function setCartItemQuantity(id, requestedQuantity) {
    const item = items.find(i => i.id === id);
    if (!item) return;

    const nextQuantity = parsePosQuantity(requestedQuantity);
    if (nextQuantity === null) {
      setScanMessage("Quantity 0.001 se 999999 tak aur maximum 3 decimal places honi chahiye.");
      return false;
    }

    const productMatches = products.filter(p => item.productId
      ? String(p.id || "") === String(item.productId)
      : String(p.code || "") === String(item.code || ""));
    if (productMatches.length !== 1) {
      alert("Product Inventory mein uniquely identify nahi hua. Stock refresh karein.");
      return false;
    }
    const product = productMatches[0];

    const otherCartQuantity = items
      .filter(i => i.id !== id && (item.productId
        ? String(i.productId || "") === String(item.productId)
        : (!i.productId && String(i.code || "") === String(item.code || ""))))
      .reduce((sum, i) => sum + i.quantity, 0);

    if (nextQuantity + otherCartQuantity > Number(product.quantity || 0)) {
      alert(`Available stock sirf ${Math.max(0, Number(product.quantity || 0) - otherCartQuantity)} hai.`);
      return false;
    }

    setItems(old => old.map(i => i.id === id ? { ...i, quantity: nextQuantity } : i));
    return true;
  }

  function commitCartQuantityDraft(id) {
    const raw = cartQuantityDrafts[id];
    if (raw === undefined) return;
    setCartQuantityDrafts(old => {
      const next = { ...old };
      delete next[id];
      return next;
    });
    setCartItemQuantity(id, raw);
  }

  function changeCartQuantity(id, amount) {
    const item = items.find(i => i.id === id);
    if (!item) return;
    setCartQuantityDrafts(old => {
      const next = { ...old };
      delete next[id];
      return next;
    });
    setCartItemQuantity(id, item.quantity + amount);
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
    const code = voucherCode.trim().toUpperCase().replace(/\s+/g, "");
    if (!code) { setVoucherMessage("Voucher code enter karein."); return; }
    const list = cloudVouchers;
    const voucher = list.find(item => String(item.code || "").toUpperCase() === code);
    if (!voucher) { setAppliedVoucher(null); setVoucherMessage("Voucher code nahi mila."); return; }
    const result = evaluateVoucher(voucher, voucherBase, getLocalDateKey());
    if (!result.ok) {
      setAppliedVoucher(null);
      const messages = {
        inactive: "Voucher inactive hai.",
        expired: "Voucher expire ho chuka hai.",
        invalid_expiry: "Voucher ki expiry date ghalat hai.",
        limit_reached: "Voucher redemption limit complete hai.",
        invalid_limit: "Voucher ki usage limit ghalat hai.",
        invalid_usage: "Voucher usage record ghalat hai.",
        invalid_discount: "Voucher discount value/type ghalat hai.",
        invalid_minimum: "Voucher ki minimum purchase setting ghalat hai.",
        minimum_not_met: "Minimum purchase " + money(voucher.minPurchase) + " honi chahiye.",
        invalid_total: "Cart total valid nahi hai.",
        no_discount: "Voucher discount calculate nahi ho saka."
      };
      setVoucherMessage(messages[result.reason] || "Voucher valid nahi hai.");
      return;
    }
    const finalDiscount = result.discount;
    setAppliedVoucher({ id: voucher.id, code: voucher.code, type: voucher.type, value: Number(voucher.value), discount: finalDiscount });
    setVoucherMessage("Voucher applied: Rs. " + money(finalDiscount) + " discount.");
  }

  function removeVoucher() { setAppliedVoucher(null); setVoucherMessage("Voucher remove kar diya gaya."); }

  async function saveSale() {
    if (savingSale) return;
    const retrySnapshot = pendingCheckoutRef.current;
    if (!retrySnapshot && !canDiscount && discountAmount > 0) {
      alert("Staff account ko discount ki permission nahi hai. Owner se approval lein; sale save nahi hui.");
      return;
    }
    const offlineNow = navigator.onLine === false;
    if (offlineNow && !OFFLINE_POS_CHECKOUT_ENABLED) {
      alert("Offline checkout abhi disabled hai. Server replay migration deploy aur shop acceptance approve hone ke baad enable ki jayegi. Aap cart prepare kar sakte hain; sale save nahi hogi.");
      return;
    }
    if (offlineNow && retrySnapshot) {
      alert("Pichla cloud checkout confirmation pending hai. Internet reconnect karke original request retry karein; isay nayi offline sale na banayein.");
      return;
    }
    if (!retrySnapshot && offlineNow && cloudStatus !== "offline-ready" && cloudStatus !== "ready") {
      alert("Offline POS ke liye verified recent cloud snapshot zaroori hai. Internet reconnect karke stock refresh karein.");
      return;
    }
    if (!retrySnapshot && !offlineNow && cloudStatus !== "ready") {
      alert("Cloud POS abhi ready nahi. Internet aur branch connection check karein.");
      return;
    }
    if (!retrySnapshot && !items.length) {
      alert("Pehle Inventory se product select karein.");
      return;
    }
    if (!retrySnapshot && (!Number.isFinite(discountAmount) || discountAmount < 0 || discountAmount > subtotal)) {
      alert("Discount valid enter karein.");
      return;
    }
    if (!retrySnapshot && !splitTenderEnabled && !offlineSplitTenderEnabled && (!Number.isFinite(receivedAmount) || receivedAmount < 0)) {
      alert("Payment amount valid enter karein.");
      return;
    }
    if (!retrySnapshot && splitTenderEnabled && tenderTotals.error) {
      alert("Payment allocation valid karein: " + tenderTotals.error);
      return;
    }
    if (!retrySnapshot && splitTenderEnabled && (!Number.isFinite(physicalCashReceived) || physicalCashReceived < 0)) {
      alert("Physical cash received amount valid enter karein.");
      return;
    }

    const session = getCloudSessionContext();
    if (offlineNow && !retrySnapshot) {
      if (!session.businessId || !session.userId || !branchId) {
        alert("Offline sale ke liye pehle online login aur branch snapshot zaroori hai.");
        return;
      }
      if (offlineSplitTenderEnabled && !offlineSplitTenderSummary) {
        alert("Offline split payment amounts check karein. Cash received cash allocation se kam nahi ho sakta aur total invoice se zyada nahi ho sakta.");
        return;
      }
      if (appliedVoucher) {
        alert("Voucher redemption offline supported nahi. Voucher remove karein ya internet reconnect karein.");
        return;
      }
      setSavingSale(true);
      offlineEnqueueInFlightRef.current = true;
      try {
        const snapshot = await loadVerifiedOfflinePosSnapshot({
          expectedContext: session,
          currentContext: getCloudSessionContext(),
          branchId,
          networkOnline: false
        });
        if (!snapshot) throw new Error("Offline stock snapshot 24 ghantay se purana hai ya available nahi. Internet reconnect karein.");
        const tax = snapshot.posTaxSettings;
        if (!tax || typeof tax.enabled !== "boolean") {
          throw new Error("Cached POS tax settings missing hain. Online reconnect karke stock aur tax settings refresh karein.");
        }
        const offlineTaxTotals = calculateOfflinePosQuote({
          subtotal,
          discount: manualDiscountAmount,
          taxSettings: tax
        });
        const offlineTotal = Number(offlineTaxTotals.total.toFixed(2));
        const offlineAllocations = offlineSplitTenderEnabled
          ? offlineSplitTenderSummary.allocations
          : receivedAmount > 0
            ? [{ method: normalizePosPaymentMethod(paymentMethod), amount: Math.min(receivedAmount, offlineTotal) }]
            : [];
        const offlineCashReceived = offlineSplitTenderEnabled
          ? offlineSplitTenderSummary.cashReceived
          : paymentMethod === "Cash" ? receivedAmount : 0;
        const offlineTender = calculateSplitTender({
          total: offlineTotal,
          allocations: offlineAllocations,
          cashReceived: offlineCashReceived
        });
        if (offlineTender.error) throw new Error(offlineTender.error);
        for (const item of items) {
          const matches = (snapshot.products || []).filter(product => String(product.id || "") === String(item.productId || ""));
          if (matches.length !== 1) throw new Error(item.name + " cached branch stock mein uniquely identify nahi hua.");
          const cachedPrice = Number(matches[0].sale || 0);
          if (!Number.isFinite(cachedPrice) || Number(cachedPrice.toFixed(2)) !== Number(Number(item.price).toFixed(2))) {
            throw new Error(item.name + " ki cached price cart se match nahi karti. Online stock refresh karein.");
          }
        }
        const existingOfflineRows = await listOfflineSales({ businessId: session.businessId, branchId, userId: session.userId });
        const currentIdentity = getCloudSessionContext();
        if (activeBranchIdRef.current !== branchId || currentIdentity.businessId !== session.businessId || currentIdentity.userId !== session.userId) {
          throw new Error("Business ya branch change ho gayi. Offline sale queue nahi hui; active shop dobara verify karein.");
        }
        const reserved = existingOfflineRows.filter(sale => sale.status !== "synced")
          .flatMap(sale => sale.sale?.items || []);
        for (const item of items) {
          const product = snapshot.products.find(row => String(row.id || "") === String(item.productId || ""));
          const alreadyReserved = reserved.filter(row => String(row.productId || "") === String(item.productId || ""))
            .reduce((sum, row) => sum + Number(row.quantity || 0), 0);
          if (alreadyReserved + Number(item.quantity) > Number(product?.quantity || 0)) {
            throw new Error(item.name + " ke cached stock mein pehle se pending offline quantity reserve hai. Sale save nahi hui.");
          }
        }
        const queued = await enqueueOfflineSale({
          businessId: session.businessId,
          branchId,
          userId: session.userId,
          customerId: selectedCustomer ? (getCustomerId(selectedCustomer) || null) : null,
          customerName: selectedCustomer?.name || customer.trim() || null,
          customerPhone: selectedCustomer?.phone || customerPhone.trim() || null,
          customerAddress: selectedCustomer?.address || null,
          items: items.map(item => ({
            productId: item.productId,
            quantity: Number(item.quantity),
            unitPrice: Number(Number(item.price).toFixed(2))
          })),
          subtotal: Number(subtotal.toFixed(2)),
          discount: Number(manualDiscountAmount.toFixed(2)),
          total: offlineTotal,
          received: Number(offlineTender.applied.toFixed(2)),
          paymentMethod: normalizePosPaymentMethod(paymentMethod),
          paymentAllocations: offlineTender.allocations,
          cashReceived: Number(offlineTender.cashReceived.toFixed(2)),
          expectedTaxSettings: tax
        });
        const rows = await listOfflineSales({ businessId: session.businessId, branchId, userId: session.userId, statuses: ["pending", "syncing", "conflict"] });
        setOfflineRecoverySales(rows);
        setOfflineRecoveryStatus("ready");
        setItems([]);
        setDiscount(0);
        setReceived(0);
        setPaymentMethod("Cash");
        setOfflineSplitTenderEnabled(false);
        setOfflineSplitTenderRows([
          { id: "offline-cash", method: "cash", amount: "" },
          { id: "offline-jazzcash", method: "jazzcash", amount: "" }
        ]);
        setOfflineSplitCashReceived("0");
        setVoucherCode("");
        setAppliedVoucher(null);
        setVoucherMessage("");
        setSearch("");
        setQuantity(1);
        setCloudStatus("offline-ready");
        setScanMessage("Sale is device par securely queue ho gayi hai. Abhi invoice/cloud stock confirmation nahi hui. Reconnect par automatic replay hoga.");
        alert("Offline sale device par save ho gayi.\nLocal reference: " + queued.id + "\nCloud invoice abhi issue nahi hui. Internet reconnect rakhein taa-ke sale verify aur sync ho.");
      } catch (error) {
        alert(error?.message || "Offline sale local queue mein save nahi ho saki.");
      } finally {
        offlineEnqueueInFlightRef.current = false;
        setSavingSale(false);
      }
      return;
    }
    if (!session.online || !session.businessId || !branchId) {
      alert("Cloud login expire/offline hai. Dobara login karein; local sale save nahi ki jayegi.");
      setCloudStatus("error");
      return;
    }

    if (!retrySnapshot) {
      for (const item of items) {
        const matches = products.filter(p => String(p.id) === String(item.productId));
        if (matches.length !== 1) {
          alert(item.name + " ka cloud product record identify nahi hua. Sale save nahi hui.");
          return;
        }
      }
    }

    const currentPayload = {
      branch_id: branchId,
      customer_id: selectedCustomer?.id || null,
      customer_name: selectedCustomer?.name || customer.trim() || null,
      customer_phone: selectedCustomer?.phone || customerPhone.trim() || null,
      customer_address: selectedCustomer?.address || null,
      discount: Number(manualDiscountAmount.toFixed(2)),
      manual_discount: Number(manualDiscountAmount.toFixed(2)),
      voucher_code: appliedVoucher?.code || null,
      received: Number(tenderTotals.applied.toFixed(2)),
      payment_method: tenderTotals.allocations.length === 1 ? tenderTotals.allocations[0].method : "other",
      payment_allocations: tenderTotals.allocations.map(entry => ({ method: entry.method, amount: Number(entry.amount.toFixed(2)) })),
      cash_received: Number(tenderTotals.cashReceived.toFixed(2)),
      items: items.map(item => ({
        product_id: item.productId,
        quantity: Number(item.quantity)
      }))
    };

    if (!retrySnapshot) {
      try {
        idempotencyKeyRef.current = createCloudIdempotencyKey();
        pendingCheckoutRef.current = createPosCheckoutSnapshot(currentPayload, idempotencyKeyRef.current);
        persistPosCheckoutSnapshot(window.sessionStorage, session, pendingCheckoutRef.current);
      } catch (error) {
        idempotencyKeyRef.current = null;
        pendingCheckoutRef.current = null;
        pendingCheckoutOwnerRef.current = null;
        alert(error.message);
        return;
      }
    }

    const submittedCheckout = pendingCheckoutRef.current;
    if (retrySnapshot && (!pendingCheckoutOwnerRef.current ||
        String(pendingCheckoutOwnerRef.current.businessId) !== String(session.businessId) ||
        String(pendingCheckoutOwnerRef.current.userId) !== String(session.userId))) {
      alert("Pending checkout doosre business ya login se linked hai. Original business aur account par wapas ja kar hi retry karein.");
      return;
    }
    if (!retrySnapshot) {
      pendingCheckoutOwnerRef.current = { businessId: String(session.businessId), userId: String(session.userId) };
    }
    setSavingSale(true);
    try {
      const result = await commitPosSale({
        businessId: session.businessId,
        idempotencyKey: submittedCheckout.idempotencyKey,
        payload: submittedCheckout.payload
      });
      if (!result?.success || !result?.sale_id || !result?.invoice_number) {
        throw new Error("Cloud database ne sale ki complete confirmation nahi di.");
      }

      // Keep the immutable request/key until the authoritative commit and
      // the follow-up inventory refresh have both been confirmed.
      try {
        const [cloudProducts, cloudCustomers, vouchers] = await Promise.all([
          getCloudBranchProducts(submittedCheckout.payload.branch_id),
          getCloudBranchCustomers(submittedCheckout.payload.branch_id),
          getCloudBranchVouchers(submittedCheckout.payload.branch_id)
        ]);
        setProducts(cloudProducts);
        setCustomers(cloudCustomers);
        setCloudVouchers(vouchers);
      } catch (refreshError) {
        setCloudStatus("error");
        setScanMessage("Sale cloud mein commit ho chuki hai. Retry original frozen checkout ko same key ke saath confirm karega; cart edit na karein.");
        throw new Error("Sale cloud mein save ho gayi, lekin inventory refresh nahi hua. Same checkout ko retry karein; duplicate sale nahi banegi.");
      }

      clearPosCheckoutSnapshot(window.sessionStorage, session);
      pendingCheckoutRef.current = null;
      pendingCheckoutOwnerRef.current = null;
      idempotencyKeyRef.current = null;
      setCheckoutRetryPending(false);
      window.dispatchEvent(new Event("salesUpdated"));
      alert(
        "Cloud sale successfully saved!\n" +
        "Invoice: " + result.invoice_number +
        "\nTotal: Rs. " + money(result.total) +
        "\nProfit: Rs. " + money(result.profit) +
        "\nRemaining: Rs. " + money(result.remaining) +
        "\nChange: Rs. " + money(result.change_amount) +
        "\nCloud stock and voucher updated."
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
      setSplitTenderEnabled(false);
      setSplitPayments([{ id: "split-1", method: "cash", amount: "" }, { id: "split-2", method: "jazzcash", amount: "" }]);
      setSplitCashReceived("");
      setVoucherCode("");
      setAppliedVoucher(null);
      setVoucherMessage("");
      setSearch("");
      setQuantity(1);
      setScanMessage("Cloud sale saved. Invoice history is synced.");
    } catch (error) {
      // Never rebuild a timed-out request from mutable UI state.
      setCheckoutRetryPending(true);
      alert("Cloud sale confirm nahi hui: " + (error?.message || "Unknown error") +
        "\nOriginal checkout snapshot aur transaction key محفوظ hain. Retry par wahi request jayegi; cart edit/clear na karein.");
    } finally {
      setSavingSale(false);
    }
  }

  function downloadOfflineRecoveryFile() {
    try {
      const session = getCloudSessionContext();
      const json = createOfflineRecoveryExport({
        businessId: session.businessId,
        branchId,
        userId: session.userId,
        sales: offlineRecoverySales
      });
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const dateKey = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `al-syed-offline-recovery-${dateKey}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      alert(error?.message || "Offline recovery file download nahi ho saki.");
    }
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
      <header aria-label="Al Syed Business Suite Point of Sale" className="pos-brand-header">
        <img
          src={`${import.meta.env.BASE_URL}al-syed-icon.svg`}
          alt="Al Syed Group logo"
          width="54"
          height="54"
        />
        <div className="pos-brand-copy">
          <strong>AL SYED</strong>
          <span>BUSINESS SUITE</span>
          <small>POINT OF SALE</small>
        </div>
        <div className="pos-brand-meta">
          <span className="pos-live-dot" />
          <span>Smart Billing & Checkout</span>
        </div>
      </header>
      <div role="status" style={{ margin: "0 0 14px", padding: "10px 13px", borderRadius: 9, background: cloudStatus === "ready" ? "#ecfdf5" : cloudStatus === "offline-ready" ? "#eff6ff" : "#fff7ed", color: cloudStatus === "ready" ? "#065f46" : cloudStatus === "offline-ready" ? "#1e40af" : "#9a3412", border: "1px solid " + (cloudStatus === "ready" ? "#a7f3d0" : cloudStatus === "offline-ready" ? "#bfdbfe" : "#fed7aa"), fontSize: 13 }}>
        {cloudStatus === "ready" ? "Cloud POS connected • Stock, checkout, voucher and invoice sync active." : cloudStatus === "offline-ready" ? "Offline catalogue loaded • Cached stock/customer data only. " + (OFFLINE_POS_CHECKOUT_ENABLED ? "Offline sale queue is enabled; cloud invoice and stock confirmation happen after reconnect. " : "Offline checkout is disabled; reconnect before saving a sale. ") + (scanMessage || "") : cloudStatus === "loading" ? "Cloud POS data load ho raha hai..." : "Cloud POS unavailable • Local checkout disabled to protect stock accuracy. " + (scanMessage || "")}
      </div>
      {offlineRecoverySales.length > 0 && (
        <section style={{ ...cardStyle, marginBottom: 16, borderColor: "#fbbf24", background: "#fffbeb" }} aria-label="Offline sale recovery">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
            <h3 style={{ ...sectionTitle, margin: 0, color: "#92400e" }}>
              <Receipt size={18} /> Pending Offline Sales Recovery
            </h3>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#92400e" }}>
              {offlineRecoverySales.length} unconfirmed {offlineRecoverySales.length === 1 ? "sale" : "sales"}
            </span>
          </div>
          <p style={{ margin: "0 0 12px", color: "#78350f", fontSize: 13 }}>
            {OFFLINE_POS_CHECKOUT_ENABLED ? "These sales are saved on this device but are not confirmed by the cloud. Automatic replay starts after reconnect; records remain until the server confirms them. " : "These sales are saved on this device but are not confirmed by the cloud. Automatic replay is currently disabled pending server rollout and shop acceptance; records will stay on this device. "}Download a private recovery copy before clearing browser data or changing devices.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <button type="button" style={buttonStyle} onClick={downloadOfflineRecoveryFile}>
              <Download size={15} /> Download Recovery File
            </button>
            <span style={{ color: "#92400e", fontSize: 11 }}>
              Contains customer and sale details. Store it securely; it is not uploaded to the cloud.
            </span>
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {offlineRecoverySales.map(sale => (
              <div key={sale.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 12px", borderRadius: 9, border: "1px solid #fde68a", background: "#fff" }}>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ display: "block", color: "#172554", fontSize: 13 }}>
                    {sale.sale?.customerName || "Walk-in customer"}
                  </strong>
                  <span style={{ display: "block", color: "#64748b", fontSize: 12 }}>
                    {Number(sale.sale?.items?.length || 0)} items · {sale.createdAt ? new Date(sale.createdAt).toLocaleString("en-PK") : "Date unavailable"}
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <strong style={{ display: "block", color: "#172554", fontSize: 14 }}>Rs. {money(sale.sale?.total)}</strong>
                  <span style={{ color: sale.status === "conflict" ? "#b42318" : "#92400e", fontSize: 11, fontWeight: 700 }}>
                    {String(sale.status || "unknown").replace(/_/g, " ").toUpperCase()}
                  </span>
                  {sale.lastError ? (
                    <span role="status" style={{ display: "block", maxWidth: 420, marginTop: 4, color: "#9a3412", fontSize: 11, textAlign: "right", overflowWrap: "anywhere" }}>
                      {sale.lastError}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {offlineRecoveryStatus === "error" && (
        <div role="status" style={{ margin: "0 0 14px", padding: "9px 12px", borderRadius: 9, background: "#fff7ed", color: "#9a3412", fontSize: 12 }}>
          Offline recovery list abhi load nahi ho saki. Aapki saved sales delete nahi ki gayi hain.
        </div>
      )}
      <style>{`
        .pos-camera-frame video {
          width:100% !important;
          height:100% !important;
          max-width:100% !important;
          max-height:280px !important;
          object-fit:contain !important;
        }
        .pos-camera-frame #reader__scan_region {
          width:100% !important;
          min-height:0 !important;
          height:100% !important;
        }
        .pos-brand-header {
          display:flex; align-items:center; gap:13px;
          padding:4px 2px 15px; margin-bottom:14px;
          border-bottom:1px solid #e5e7eb;
        }
        .pos-brand-header > img {
          display:block; width:54px; height:54px; object-fit:contain; flex:0 0 auto;
        }
        .pos-brand-copy { display:grid; gap:2px; min-width:0; }
        .pos-brand-copy strong { color:#172554; font-size:19px; font-weight:850; letter-spacing:.12em; line-height:1.15; }
        .pos-brand-copy span { color:#9a7435; font-size:11px; font-weight:800; letter-spacing:.16em; }
        .pos-brand-copy small { color:#64748b; font-size:11px; letter-spacing:.12em; }
        .pos-brand-meta {
          display:flex; align-items:center; gap:8px; margin-left:auto;
          color:#64748b; font-size:12px; font-weight:650;
        }
        .pos-live-dot { width:8px; height:8px; border-radius:50%; background:#16a34a; box-shadow:0 0 0 4px #dcfce7; }
        .pos-layout {
          display:grid;
          grid-template-columns:minmax(0,1.25fr) minmax(320px,.75fr);
          gap:16px;
          align-items:start;
        }
        .pos-layout > div { min-width:0; }
        .pos-layout > div:first-child { display:grid; gap:14px; align-content:start; }
        .pos-layout > div:last-child { display:grid; gap:14px; align-content:start; }
        .pos-layout section { min-width:0; }
        .pos-cart-row {
          display:grid;
          grid-template-columns:minmax(0,1fr) auto;
          align-items:center;
          gap:12px;
          padding:12px 0;
          border-bottom:1px solid #e8edf4;
        }
        .pos-cart-controls { justify-content:flex-start; flex-wrap:nowrap; gap:5px; }
        .pos-cart-columns {
          display:grid; grid-template-columns:minmax(0,1fr) auto 105px 120px;
          gap:10px; padding:9px 0; color:#64748b; font-size:11px;
          font-weight:800; text-transform:uppercase; letter-spacing:.05em;
          border-bottom:1px solid #dbe3ef;
        }
        .pos-cart-product { min-width:0; display:grid; gap:4px; }
        .pos-cart-product strong { color:#172554; font-size:13px; overflow-wrap:anywhere; }
        .pos-cart-product small { color:#64748b; font-size:11px; }
        .pos-cart-price { color:#475569; font-size:13px; white-space:nowrap; }
        .pos-cart-amount { color:#1d4ed8; font-size:13px; white-space:nowrap; }
        .pos-payment-methods {
          display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px;
        }
        .pos-payment-methods button {
          min-height:42px; border:1px solid #cbd5e1; border-radius:9px;
          padding:9px 10px; background:#fff; color:#334155;
          font-size:12px; font-weight:700; cursor:pointer;
        }
        .pos-payment-methods button.is-selected {
          color:#fff; background:#172554; border-color:#172554;
          box-shadow:0 0 0 2px rgba(23,37,84,.12);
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
          justify-content:flex-start;
          gap:5px;
          flex-wrap:nowrap;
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


        /* POS WORKSPACE 3D FINISH — visual-only, touch-safe and motion-aware */
        .pos-brand-header > img {
          filter: drop-shadow(0 7px 10px rgba(23, 37, 84, .16))
            drop-shadow(0 0 9px rgba(214, 179, 106, .12));
        }
        .pos-cart-row {
          border-radius: 9px;
          transition: background .2s ease, border-color .2s ease;
        }
        .pos-cart-product strong {
          text-shadow: 0 1px 0 rgba(255, 255, 255, .8);
        }
        .pos-payment-methods button,
        .pos-product,
        .pos-cart-controls button,
        .pos-mobile-save {
          transition:
            transform .2s cubic-bezier(.2,.75,.25,1),
            box-shadow .2s ease,
            border-color .2s ease,
            background .2s ease;
        }
        .pos-payment-methods button {
          box-shadow: 0 2px 5px rgba(23, 37, 84, .045),
            inset 0 1px 0 rgba(255, 255, 255, .9);
        }
        .pos-payment-methods button.is-selected {
          background: linear-gradient(125deg, #243b63, #14243d);
          border-color: #d6b36a;
          box-shadow: 0 5px 12px rgba(23, 37, 84, .16),
            inset 0 1px 0 rgba(255, 255, 255, .12),
            0 0 0 1px rgba(214, 179, 106, .16);
        }
        .pos-product {
          background: linear-gradient(145deg, #fff 0%, #f8faff 100%);
          box-shadow: 0 3px 8px rgba(23, 37, 84, .045),
            inset 0 1px 0 rgba(255, 255, 255, .95);
        }
        .pos-product:focus-visible,
        .pos-payment-methods button:focus-visible,
        .pos-cart-controls button:focus-visible,
        .pos-mobile-save:focus-visible {
          outline: 3px solid rgba(214, 179, 106, .72);
          outline-offset: 2px;
        }
        .pos-stat {
          background: linear-gradient(145deg, #fff 0%, #f5f8fc 100%);
          box-shadow: 0 3px 9px rgba(23, 37, 84, .045),
            inset 0 1px 0 rgba(255, 255, 255, .95);
        }
        .pos-mobile-checkout {
          background: rgba(255, 255, 255, .96);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
        }
        @media (hover: hover) and (pointer: fine) {
          .pos-product:not(:disabled):hover {
            transform: translateY(-3px) perspective(700px) rotateX(1deg);
            border-color: rgba(201, 164, 92, .62);
            box-shadow: 0 10px 20px rgba(23, 37, 84, .11),
              inset 0 1px 0 rgba(255, 255, 255, .98);
          }
          .pos-payment-methods button:hover,
          .pos-cart-controls button:hover,
          .pos-mobile-save:hover {
            transform: translateY(-2px);
            box-shadow: 0 6px 13px rgba(23, 37, 84, .12);
          }
          .pos-cart-row:hover {
            background: rgba(239, 244, 251, .58);
          }
        }
        .pos-product:active:not(:disabled),
        .pos-payment-methods button:active,
        .pos-cart-controls button:active,
        .pos-mobile-save:active {
          transform: translateY(1px) scale(.99);
        }
        @media (prefers-reduced-motion: reduce) {
          .pos-cart-row,
          .pos-payment-methods button,
          .pos-product,
          .pos-cart-controls button,
          .pos-mobile-save {
            transition: none !important;
          }
          .pos-product:not(:disabled):hover,
          .pos-payment-methods button:hover,
          .pos-cart-controls button:hover,
          .pos-mobile-save:hover,
          .pos-product:active:not(:disabled),
          .pos-payment-methods button:active,
          .pos-cart-controls button:active,
          .pos-mobile-save:active {
            transform: none !important;
          }
        }

        @media(max-width:900px) {
          .pos-layout { grid-template-columns:minmax(0,1fr) minmax(300px,.85fr); gap:12px; }
        }

        @media(max-width:650px) {
          .pos-brand-header { gap:9px; padding-bottom:11px; }
          .pos-brand-header > img { width:43px; height:43px; }
          .pos-brand-copy strong { font-size:16px; }
          .pos-brand-meta { display:none; }
          .pos-layout { grid-template-columns:minmax(0,1fr); }
          .pos-products { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
          .pos-stat-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .pos-cart-columns { display:none; }
          .pos-cart-row { grid-template-columns:minmax(0,1fr); align-items:stretch; gap:8px; }
          .pos-cart-controls { width:100%; justify-content:flex-start; }
          .pos-cart-price, .pos-cart-amount { display:inline-block; }
          .pos-cart-amount { font-size:15px; }
          .pos-payment-methods { grid-template-columns:repeat(2,minmax(0,1fr)); }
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

          <section style={{
            ...cardStyle,
            background: "#f8faff",
            borderColor: "#dbeafe"
          }}>
            <h3 style={sectionTitle}>
              <ScanBarcode size={19} /> Universal Product Search
            </h3>

            <form onSubmit={handleSearchSubmit} style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
              <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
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
              <button
                type="submit"
                style={{ ...buttonStyle, flexShrink: 0, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8", padding: "10px 12px" }}
              >
                Add
              </button>
            </form>

            {cameraScanningSupported && (
              <>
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
              className="pos-camera-frame"
              style={{
                display: cameraOpen || cameraLoading ? "block" : "none",
                width: "100%",
                maxWidth: 420,
                height: 280,
                marginTop: 14,
                overflow: "hidden",
                borderRadius: 10,
                background: "#0b1220"
              }}
            />
              </>
            )}

            {cameraMessage && (
              <p style={{ fontSize: 13, color: "#1d4ed8", marginBottom: 0 }}>
                {cameraMessage}
              </p>
            )}

            <p style={{ fontSize: 12, color: "#64748b", marginBottom: 0 }}>
              Manual search mein product select karein. USB/Bluetooth scanner code type karke Enter bhejega.
            </p>
          </section>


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
              <>
                <div className="pos-cart-columns" aria-hidden="true">
                  <span>Product</span><span>Quantity</span><span>Price</span><span>Amount</span>
                </div>
                {items.map(item => (
                  <div className="pos-cart-row" key={item.id}>
                    <div className="pos-cart-product">
                      <strong>{item.name}</strong>
                      <small>Code: {item.code}</small>
                    </div>
                    <div className="pos-cart-controls">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.name} quantity`}
                        style={buttonStyle}
                        onClick={() => changeCartQuantity(item.id, -1)}
                        disabled={item.quantity <= 1}
                      >
                        <Minus size={14} />
                      </button>
                      <input
                        type="number"
                        min="0.001"
                        max="999999"
                        step="0.001"
                        aria-label={`Quantity for ${item.name}`}
                        value={cartQuantityDrafts[item.id] ?? item.quantity}
                        onChange={event => setCartQuantityDrafts(old => ({ ...old, [item.id]: event.target.value }))}
                        onBlur={() => commitCartQuantityDraft(item.id)}
                        style={{ ...inputStyle, width: 76, padding: "8px 5px", textAlign: "center" }}
                      />
                      <button
                        type="button"
                        aria-label={`Increase ${item.name} quantity`}
                        style={buttonStyle}
                        onClick={() => changeCartQuantity(item.id, 1)}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        type="button"
                        title="Remove item"
                        aria-label={`Remove ${item.name}`}
                        style={{ ...buttonStyle, color: "#b91c1c", padding: "8px" }}
                        onClick={() => removeItem(item.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <span className="pos-cart-price">Rs. {money(item.price)}</span>
                    <strong className="pos-cart-amount">Rs. {money(item.price * item.quantity)}</strong>
                  </div>
                ))}
              </>
            )}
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
                min="0.001"
                max="999999"
                step="0.001"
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

            {canDiscount && (
              <>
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
              </>
            )}

            <div style={{ display: "grid", gap: 5, marginTop: 14, color: "#475569", fontSize: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Subtotal</span><strong>Rs. {money(subtotal)}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Discount</span><strong>Rs. {money(discountAmount)}</strong></div>
              {businessTaxSettings.taxEnabled && taxTotals.taxRate > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>{taxTotals.taxLabel} ({money(taxTotals.taxRate)}% {taxTotals.taxMode})</span><strong>Rs. {money(taxTotals.taxAmount)}</strong>
                </div>
              )}
            </div>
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

            {selectedCustomer && <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 9, background: "#ecfeff", color: "#155e75", fontSize: 13 }}><strong>Estimated loyalty points:</strong> {loyaltyPointsEarned} pts <span style={{ color: "#64748b" }}>(1 point per Rs. 100 eligible sale before tax)</span></div>}

            {OFFLINE_POS_CHECKOUT_ENABLED && navigator.onLine === false && (
              <button
                type="button"
                onClick={() => setOfflineSplitTenderEnabled(value => !value)}
                aria-pressed={offlineSplitTenderEnabled}
                style={{ ...buttonStyle, width: "100%", marginTop: 12, background: offlineSplitTenderEnabled ? "#eff6ff" : "#fff" }}
              >
                {offlineSplitTenderEnabled ? "Use single payment instead" : "Use split payment (offline)"}
              </button>
            )}
            {OFFLINE_POS_CHECKOUT_ENABLED && offlineSplitTenderEnabled && navigator.onLine === false && (
              <div style={{ border: "1px solid #bfdbfe", borderRadius: 10, padding: 12, marginTop: 8 }}>
                <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>Offline split payment allocations</strong>
                {offlineSplitTenderRows.map((row, index) => (
                  <div key={row.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr) auto", gap: 7, marginBottom: 8 }}>
                    <select
                      aria-label={"Offline payment method " + (index + 1)}
                      value={row.method}
                      onChange={event => setOfflineSplitTenderRows(rows => rows.map(item => item.id === row.id ? { ...item, method: event.target.value } : item))}
                      style={inputStyle}
                    >
                      {["cash", "jazzcash", "easypaisa", "bank", "card"].map(method => <option key={method} value={method}>{method === "bank" ? "Bank Transfer" : method[0].toUpperCase() + method.slice(1)}</option>)}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label={"Offline allocated amount " + (index + 1)}
                      placeholder="Amount (Rs.)"
                      value={row.amount}
                      onChange={event => setOfflineSplitTenderRows(rows => rows.map(item => item.id === row.id ? { ...item, amount: event.target.value } : item))}
                      style={inputStyle}
                    />
                    <button type="button" aria-label="Remove offline payment allocation" disabled={offlineSplitTenderRows.length <= 1} onClick={() => setOfflineSplitTenderRows(rows => rows.filter(item => item.id !== row.id))} style={{ ...buttonStyle, padding: "7px 9px" }}>×</button>
                  </div>
                ))}
                <button type="button" onClick={() => setOfflineSplitTenderRows(rows => rows.length >= 10 ? rows : [...rows, { id: globalThis.crypto?.randomUUID?.() || String(Date.now()), method: "easypaisa", amount: "" }])} disabled={offlineSplitTenderRows.length >= 10} style={buttonStyle}>+ Add payment method</button>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginTop: 12 }}>Physical cash received (Rs.)</label>
                <input type="number" min="0" step="0.01" value={offlineSplitCashReceived} onChange={event => setOfflineSplitCashReceived(event.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
                <div role="status" style={{ marginTop: 8, fontSize: 12, color: offlineSplitTenderSummary ? "#166534" : "#b91c1c" }}>
                  {offlineSplitTenderSummary
                    ? "Applied: Rs. " + money(offlineSplitTenderSummary.applied) + " · Due: Rs. " + money(offlineSplitTenderSummary.remaining) + " · Cash change: Rs. " + money(offlineSplitTenderSummary.change)
                    : "Amounts durust karein: allocations invoice total se zyada na hon aur physical cash cash allocation se kam na ho."}
                </div>
              </div>
            )}

            {navigator.onLine !== false && (
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, marginTop: 12 }}>
              <input type="checkbox" checked={splitTenderEnabled} onChange={event => {
                const enabled = event.target.checked;
                setSplitTenderEnabled(enabled);
                if (enabled) {
                  setSplitPayments([
                    { id: "split-1", method: normalizePosPaymentMethod(paymentMethod), amount: received || "" },
                    { id: "split-2", method: "jazzcash", amount: "" }
                  ]);
                  setSplitCashReceived(paymentMethod === "Cash" ? String(received || "") : "");
                }
              }} />
              Split payment between multiple methods
            </label>
            )}

            {!offlineSplitTenderEnabled && (!splitTenderEnabled ? (
              <>
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginTop: 12 }}>Payment Received (Rs.)</label>
                <input type="number" min="0" value={received} onChange={e => setReceived(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
                <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginTop: 12 }}>Payment Method</label>
                <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} style={{ ...inputStyle, marginTop: 6 }}>
                  <option value="Cash">Cash</option>
                  <option value="JazzCash">JazzCash</option>
                  <option value="Easypaisa">Easypaisa</option>
                  <option value="Card">Card</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </>
            ) : (
              <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
                {splitPayments.map((entry, index) => (
                  <div key={entry.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr) auto", gap: 7, alignItems: "end" }}>
                    <label style={{ fontSize: 12, fontWeight: 650 }}>
                      Method {index + 1}
                      <select value={entry.method} onChange={e => setSplitPayments(old => old.map(row => row.id === entry.id ? { ...row, method: e.target.value } : row))} style={{ ...inputStyle, marginTop: 5 }}>
                        <option value="cash">Cash</option>
                        <option value="jazzcash">JazzCash</option>
                        <option value="easypaisa">Easypaisa</option>
                        <option value="bank">Bank Transfer</option>
                        <option value="card">Card</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 650 }}>
                      Amount applied
                      <input type="number" min="0" step="0.01" value={entry.amount} onChange={e => setSplitPayments(old => old.map(row => row.id === entry.id ? { ...row, amount: e.target.value } : row))} style={{ ...inputStyle, marginTop: 5 }} />
                    </label>
                    <button type="button" disabled={splitPayments.length <= 1} onClick={() => setSplitPayments(old => old.filter(row => row.id !== entry.id))} style={{ ...buttonStyle, padding: "9px 10px", color: "#b91c1c" }} aria-label={"Remove payment method " + (index + 1)}>×</button>
                  </div>
                ))}
                <button type="button" onClick={() => setSplitPayments(old => [...old, { id: "split-" + Date.now(), method: "easypaisa", amount: "" }])} disabled={splitPayments.length >= 10} style={{ ...buttonStyle, justifySelf: "start" }}>+ Add payment method</button>
                {splitCashApplied > 0 && (
                  <label style={{ fontSize: 12, fontWeight: 650 }}>
                    Physical cash received (Rs.)
                    <input type="number" min="0" step="0.01" value={splitCashReceived} onChange={e => setSplitCashReceived(e.target.value)} placeholder={"Default: Rs. " + money(splitCashApplied)} style={{ ...inputStyle, marginTop: 5 }} />
                  </label>
                )}
                {tenderTotals.error && <div role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>{tenderTotals.error}</div>}
              </div>
            ))}

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(2,minmax(0,1fr))",
              gap: 9,
              marginTop: 13
            }}>
              <div className="pos-stat">
                <span style={{ fontSize: 11, color: "#64748b" }}>Remaining Due</span>
                <strong style={{ color: displayedRemaining > 0 ? "#b91c1c" : "#15803d" }}>
                  Rs. {money(displayedRemaining)}
                </strong>
              </div>
              <div className="pos-stat">
                <span style={{ fontSize: 11, color: "#64748b" }}>Change Return</span>
                <strong style={{ color: "#15803d" }}>
                  Rs. {money(displayedChange)}
                </strong>
              </div>
            </div>

            <button
              type="button"
              className="pos-desktop-save"
              onClick={saveSale}
              disabled={!items.length || (cloudStatus !== "ready" && !(OFFLINE_POS_CHECKOUT_ENABLED && navigator.onLine === false && cloudStatus === "offline-ready")) || savingSale}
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
              <Receipt size={19} /> {savingSale ? "Saving Cloud Sale..." : "Save Cloud Sale"}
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
              {displayedRemaining > 0
                ? "Due: Rs. " + money(displayedRemaining)
                : "Change: Rs. " + money(displayedChange)}
            </small>
          </div>
          <button
            type="button"
            className="pos-mobile-save"
            onClick={saveSale}
            disabled={!items.length || (cloudStatus !== "ready" && !(OFFLINE_POS_CHECKOUT_ENABLED && navigator.onLine === false && cloudStatus === "offline-ready")) || savingSale}
          >
            <Receipt size={18} /> {savingSale ? "Saving..." : "Save Cloud Sale"}
          </button>
        </div>
      </div>

      {checkoutRetryPending && (
        <div role="alertdialog" aria-modal="true" aria-label="Checkout confirmation pending" style={{
          position: "fixed", inset: 0, zIndex: 10000, background: "rgba(15,23,42,.72)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 20
        }}>
          <div style={{ width: "min(100%, 420px)", background: "#fff", borderRadius: 16, padding: 22, boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
            <strong style={{ display: "block", color: "#92400e", fontSize: 17, marginBottom: 9 }}>Checkout confirmation pending</strong>
            <p style={{ color: "#334155", fontSize: 14, lineHeight: 1.55 }}>
              Pehli request ka result confirm nahi hua. Cart aur payment details lock hain.
              Retry dabane se bilkul wahi original request aur transaction key dobara jayegi.
            </p>
            <button type="button" onClick={saveSale} disabled={savingSale} style={{
              width: "100%", border: 0, borderRadius: 10, padding: 13, background: "#15803d",
              color: "#fff", fontWeight: 750, fontSize: 15, cursor: savingSale ? "wait" : "pointer"
            }}>{savingSale ? "Confirming original checkout..." : "Retry Original Checkout"}</button>
          </div>
        </div>
      )}
    </div>
  );
}


export default function Sales(props) {
  const [cartCount, setCartCount] = useState(0);
  const [design, setDesign] = useState(() => readPosDesign(() => window.localStorage));
  const switchDisabled = !canSwitchPosDesign(cartCount);

  useEffect(() => {
    writePosDesign(() => window.localStorage, design);
  }, [design]);

  return (
    <div className="pos-design-shell">
      <div
        role="group"
        aria-label="Choose POS design"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          margin: "0 0 14px",
          padding: "10px 12px",
          border: "1px solid #e2e8f0",
          borderRadius: 12,
          background: "linear-gradient(110deg,#f8fafc 0%,#fff 65%,#fffbeb 100%)"
        }}
      >
        <div style={{ display: "grid", gap: 2 }}>
          <strong style={{ color: "#172554", fontSize: 13 }}>POS DISPLAY</strong>
          <span style={{ color: "#64748b", fontSize: 11 }}>Apni pasand ka billing layout select karein</span>
        </div>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          <button
            type="button"
            aria-pressed={design === "classic"}
            onClick={() => setDesign("classic")}
            disabled={switchDisabled}
            style={{
              border: design === "classic" ? "1px solid #b58a3a" : "1px solid #cbd5e1",
              background: design === "classic" ? "#172554" : "#fff",
              color: design === "classic" ? "#fff" : "#172554",
              borderRadius: 9,
              padding: "9px 13px",
              minHeight: 38,
              fontSize: 12,
              fontWeight: 750,
              cursor: switchDisabled ? "not-allowed" : "pointer",
              opacity: switchDisabled ? 0.55 : 1
            }}
          >
            Classic POS
          </button>
          <button
            type="button"
            aria-pressed={design === "screenshot"}
            onClick={() => setDesign("screenshot")}
            disabled={switchDisabled}
            style={{
              border: design === "screenshot" ? "1px solid #b58a3a" : "1px solid #cbd5e1",
              background: design === "screenshot" ? "#172554" : "#fff",
              color: design === "screenshot" ? "#fff" : "#172554",
              borderRadius: 9,
              padding: "9px 13px",
              minHeight: 38,
              fontSize: 12,
              fontWeight: 750,
              cursor: switchDisabled ? "not-allowed" : "pointer",
              opacity: switchDisabled ? 0.55 : 1
            }}
          >
            Modern POS
          </button>
        </div>
        {cartCount > 0 && <span role="status" style={{ flexBasis: "100%", color: "#92400e", fontSize: 11 }}>Pehle current cart ki sale complete ya clear karein; unsaved items ke dauran design switch lock hai.</span>}
      </div>
      {design === "classic"
        ? <ClassicSales {...props} onCartStateChange={setCartCount} />
        : <ScreenshotSales {...props} onCartStateChange={setCartCount} />}
    </div>
  );
}
