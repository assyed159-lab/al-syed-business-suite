import { createOfflineSaleEnvelope, isOfflineSnapshotFresh } from "./offlinePosUtils.js";

const DB_NAME = "alsyed_business_suite_offline";
const DB_VERSION = 2;
const SNAPSHOTS = "branch_snapshots";
const OUTBOX = "sales_outbox";

function requireIndexedDB() {
  if (!globalThis.indexedDB) {
    throw new Error("Is browser mein secure offline storage available nahi. Updated browser use karein.");
  }
  return globalThis.indexedDB;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = requireIndexedDB().open(DB_NAME, DB_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SNAPSHOTS)) {
        db.createObjectStore(SNAPSHOTS, { keyPath: "key" });
      }
      const store = db.objectStoreNames.contains(OUTBOX)
        ? request.transaction.objectStore(OUTBOX)
        : db.createObjectStore(OUTBOX, { keyPath: "id" });
      // Rebuild the compound index when upgrading the previous v1 schema.
      if (store.indexNames.contains("by_branch_status")) store.deleteIndex("by_branch_status");
      store.createIndex("by_branch_status", ["businessId", "branchId", "userId", "status"], { unique: false });
      if (!store.indexNames.contains("by_created_at")) {
        store.createIndex("by_created_at", "createdAt", { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (settled) {
        // A blocked open may later succeed after another tab closes. Do not leak
        // a connection after the caller has already received the blocked error.
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error || new Error("Offline database open nahi hua."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("Offline database update doosri open app window ki wajah se ruk gaya."));
    };
  });
}

function runTransaction(storeNames, mode, operation) {
  return openDatabase().then((db) => new Promise((resolve, reject) => {
    let result;
    const tx = db.transaction(storeNames, mode);
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onerror = () => { const error = tx.__offlineOperationError || tx.error; db.close(); reject(error || new Error("Offline database transaction fail ho gayi.")); };
    tx.onabort = () => { const error = tx.__offlineOperationError || tx.error; db.close(); reject(error || new Error("Offline database transaction cancel ho gayi.")); };
    try {
      result = operation(tx);
    } catch (error) {
      try { tx.abort(); } catch {}
      db.close();
      reject(error);
    }
  }));
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Offline database request fail ho gayi."));
  });
}

function snapshotKey(businessId, branchId, userId) {
  if (!businessId || !branchId || !userId) throw new Error("Business, branch aur user ID zaroori hain.");
  return businessId + ":" + branchId + ":" + userId;
}

export async function saveOfflineBranchSnapshot({ businessId, branchId, userId, products, customers = [], posTaxSettings = { enabled: false, rate: 0, label: "Tax", mode: "exclusive" }, cachedAt = new Date().toISOString() }) {
  const key = snapshotKey(businessId, branchId, userId);
  if (!Array.isArray(products) || !Array.isArray(customers) || !Number.isFinite(Date.parse(cachedAt))) {
    throw new Error("Offline inventory/customer snapshot durust nahi.");
  }
  const record = {
    key, businessId, branchId, userId, cachedAt,
    products: structuredClone(products),
    customers: structuredClone(customers),
    posTaxSettings: structuredClone(posTaxSettings)
  };
  await runTransaction([SNAPSHOTS], "readwrite", tx => tx.objectStore(SNAPSHOTS).put(record));
  return { key, cachedAt, productCount: products.length, customerCount: customers.length };
}

export async function getOfflineBranchSnapshot({ businessId, branchId, userId }) {
  const key = snapshotKey(businessId, branchId, userId);
  return runTransaction([SNAPSHOTS], "readonly", tx => requestResult(tx.objectStore(SNAPSHOTS).get(key)));
}

export async function getFreshOfflineBranchSnapshot({ businessId, branchId, userId, maxAgeMs, now = Date.now() }) {
  const snapshot = await getOfflineBranchSnapshot({ businessId, branchId, userId });
  return isOfflineSnapshotFresh(snapshot, { maxAgeMs, now }) ? snapshot : null;
}

export async function enqueueOfflineSale(input, options = {}) {
  const envelope = createOfflineSaleEnvelope(input, options);
  const stockLimits = options.stockLimits || null;
  return runTransaction([OUTBOX], "readwrite", tx => {
    const store = tx.objectStore(OUTBOX);
    return new Promise((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => {
        try {
          if (stockLimits) {
            const scopedRows = request.result.filter(row =>
              row.businessId === envelope.businessId &&
              row.branchId === envelope.branchId &&
              row.userId === envelope.userId &&
              row.status !== "synced"
            );
            const productIds = [...new Set(envelope.sale.items.map(item => item.productId))];
            for (const productId of productIds) {
              const limit = Number(stockLimits[productId]);
              if (!Number.isFinite(limit) || limit < 0) {
                throw new Error("Offline stock snapshot mein product quantity missing hai.");
              }
              const reserved = scopedRows.reduce((sum, row) =>
                sum + (row.sale?.items || [])
                  .filter(saved => String(saved.productId || "") === productId)
                  .reduce((itemSum, saved) => itemSum + Number(saved.quantity || 0), 0), 0
              );
              const requested = envelope.sale.items
                .filter(item => item.productId === productId)
                .reduce((sum, item) => sum + item.quantity, 0);
              if (reserved + requested > limit) {
                throw new Error("Offline stock reservation limit exceed ho gayi. Is product ki pending local sales bhi count hoti hain.");
              }
            }
          }
          store.add(envelope);
          resolve(envelope);
        } catch (error) {
          tx.__offlineOperationError = error;
          try { tx.abort(); } catch {}
          reject(error);
        }
      };
      request.onerror = () => reject(request.error || new Error("Offline outbox read fail ho gayi."));
    });
  });
}

export async function listOfflineSales({ businessId, branchId, userId, statuses = null }) {
  if (!businessId || !branchId || !userId) throw new Error("Business, branch aur user ID zaroori hain.");
  if (statuses !== null && (!Array.isArray(statuses) || statuses.length === 0)) return [];
  return runTransaction([OUTBOX], "readonly", tx => requestResult(tx.objectStore(OUTBOX).getAll()).then(rows =>
    rows.filter(row =>
      row.businessId === businessId &&
      row.branchId === branchId &&
      row.userId === userId &&
      (statuses === null ? row.status !== "synced" : statuses.includes(row.status))
    ).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  ));
}

export async function updateOfflineSaleStatus({ id, businessId, branchId, userId }, update) {
  if (!id || !businessId || !branchId || !userId || !update || !["pending", "syncing", "conflict", "synced"].includes(update.status)) {
    throw new Error("Offline sale status update durust nahi.");
  }
  if (update.status === "synced" && (!update.serverSaleId || !update.invoiceNumber)) {
    throw new Error("Sale synced mark karne ke liye server sale ID aur invoice number zaroori hain.");
  }
  return runTransaction([OUTBOX], "readwrite", tx => {
    const store = tx.objectStore(OUTBOX);
    const request = store.get(id);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || current.businessId !== businessId || current.branchId !== branchId || current.userId !== userId) {
        tx.abort();
        return;
      }
      store.put({
        ...current,
        status: update.status,
        attempts: Number(current.attempts || 0) + (update.incrementAttempt ? 1 : 0),
        lastError: update.status === "synced" ? "" : String(update.lastError || "").slice(0, 500),
        syncedAt: update.status === "synced" ? (update.syncedAt || new Date().toISOString()) : null,
        serverSaleId: update.status === "synced" ? String(update.serverSaleId) : null,
        invoiceNumber: update.status === "synced" ? String(update.invoiceNumber) : null
      });
    };
  });
}

export async function clearOfflineUserCache({ businessId, userId }) {
  if (!businessId || !userId) {
    throw new Error("Business aur user ID zaroori hain.");
  }

  return runTransaction([SNAPSHOTS, OUTBOX], "readwrite", tx => {
    const snapshotStore = tx.objectStore(SNAPSHOTS);
    const outboxStore = tx.objectStore(OUTBOX);
    const result = {
      snapshotsDeleted: 0,
      syncedSalesDeleted: 0,
      unsyncedSalesPreserved: 0
    };

    const snapshotsRequest = snapshotStore.getAll();
    snapshotsRequest.onsuccess = () => {
      for (const snapshot of snapshotsRequest.result || []) {
        if (snapshot.businessId === businessId && snapshot.userId === userId) {
          snapshotStore.delete(snapshot.key);
          result.snapshotsDeleted += 1;
        }
      }
    };

    const outboxRequest = outboxStore.getAll();
    outboxRequest.onsuccess = () => {
      for (const sale of outboxRequest.result || []) {
        if (sale.businessId !== businessId || sale.userId !== userId) continue;
        if (sale.status === "synced") {
          outboxStore.delete(sale.id);
          result.syncedSalesDeleted += 1;
        } else {
          // Pending, syncing, conflict, and any future non-synced state are
          // retained so logout/account changes can never silently lose sales.
          result.unsyncedSalesPreserved += 1;
        }
      }
    };

    return result;
  });
}

export async function getOfflineOutboxCount({ businessId, branchId, userId }) {
  if (!businessId || !branchId || !userId) throw new Error("Business, branch aur user ID zaroori hain.");
  return runTransaction([OUTBOX], "readonly", tx => requestResult(tx.objectStore(OUTBOX).getAll()).then(rows =>
    rows.filter(row =>
      row.businessId === businessId &&
      row.branchId === branchId &&
      row.userId === userId &&
      row.status !== "synced"
    ).length
  ));
}
