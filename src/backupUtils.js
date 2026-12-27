export const PREFIX = "alsyed_suite_";
export const BACKUP_FORMAT = "alsyed-business-backup";
export const BACKUP_VERSION = 1;
export const MAX_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_BACKUP_KEYS = 5000;
export const MAX_KEY_LENGTH = 240;

export const PROTECTED_KEYS = new Set([
  "alsyed_suite_users",
  "alsyed_suite_session",
  "alsyed_suite_supabase_session",
  "alsyed_suite_local_recovery_journal"
]);

export function isBackupKey(key) {
  return typeof key === "string" &&
    key.length <= MAX_KEY_LENGTH &&
    key.startsWith(PREFIX) &&
    !PROTECTED_KEYS.has(key);
}

export function collectBusinessData(storage = globalThis.localStorage) {
  const data = {};
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!isBackupKey(key)) continue;
    const value = storage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return data;
}

export function makeBackup(data, now = new Date()) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Backup data must be an object.");
  }
  const entries = Object.entries(data);
  if (entries.length > MAX_BACKUP_KEYS) {
    throw new Error("Backup mein bohat zyada data sections hain.");
  }
  for (const [key, value] of entries) {
    if (!isBackupKey(key) || typeof value !== "string") {
      throw new Error("Backup mein invalid ya protected data mila.");
    }
    try {
      JSON.parse(value);
    } catch {
      throw new Error("Backup ke andar data corrupt hai.");
    }
  }
  const backup = {
    app: "Al Syed Business Suite",
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data
  };
  if (new TextEncoder().encode(JSON.stringify(backup)).length > MAX_FILE_SIZE) {
    throw new Error("Backup file 20 MB se bari hai.");
  }
  return backup;
}

export function validateBackup(parsed) {
  if (
    !parsed ||
    parsed.app !== "Al Syed Business Suite" ||
    parsed.format !== BACKUP_FORMAT ||
    parsed.version !== BACKUP_VERSION ||
    typeof parsed.exportedAt !== "string" ||
    Number.isNaN(Date.parse(parsed.exportedAt)) ||
    !parsed.data ||
    typeof parsed.data !== "object" ||
    Array.isArray(parsed.data)
  ) {
    throw new Error("Backup format valid nahi hai.");
  }
  const entries = Object.entries(parsed.data);
  if (entries.length > MAX_BACKUP_KEYS) {
    throw new Error("Backup mein bohat zyada data sections hain.");
  }
  for (const [key, value] of entries) {
    if (!isBackupKey(key) || typeof value !== "string") {
      throw new Error("Backup mein invalid ya protected data mila.");
    }
    try {
      JSON.parse(value);
    } catch {
      throw new Error("Backup ke andar data corrupt hai.");
    }
  }
  const normalized = JSON.stringify(parsed);
  if (new TextEncoder().encode(normalized).length > MAX_FILE_SIZE) {
    throw new Error("Backup file 20 MB se bari hai.");
  }
  return entries;
}

export function downloadJSON(data, filename) {
  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: "application/json" }
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}


/**
 * Restore a validated backup with a best-effort rollback snapshot.
 * Invalid input is rejected before touching the user's existing data.
 * localStorage has no multi-key transaction API, so writes are staged first,
 * stale keys are removed only after all incoming values have been written,
 * and the prior business data is restored if any operation fails.
 */
export function restoreBusinessData(backup, storage = globalThis.localStorage) {
  // Validate before entering the rollback path. Otherwise a malformed backup
  // could be mistaken for a failed partial write with an empty snapshot.
  const incomingEntries = validateBackup(backup);
  const previousData = collectBusinessData(storage);

  try {
    // Write incoming values first; do not remove existing records yet.
    for (const [key, value] of incomingEntries) {
      storage.setItem(key, value);
    }

    const incomingKeys = new Set(incomingEntries.map(([key]) => key));
    for (const key of Object.keys(previousData)) {
      if (!incomingKeys.has(key)) storage.removeItem(key);
    }

    return {
      success: true,
      restoredSections: incomingEntries.length,
      rollbackSucceeded: null
    };
  } catch (error) {
    try {
      const currentKeys = [];
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (isBackupKey(key)) currentKeys.push(key);
      }
      for (const key of currentKeys) storage.removeItem(key);
      for (const [key, value] of Object.entries(previousData)) {
        storage.setItem(key, value);
      }
      return {
        success: false,
        restoredSections: 0,
        rollbackSucceeded: true,
        error: error?.message || "Restore failed."
      };
    } catch (rollbackError) {
      return {
        success: false,
        restoredSections: 0,
        rollbackSucceeded: false,
        error: error?.message || "Restore failed.",
        rollbackError: rollbackError?.message || "Recovery failed."
      };
    }
  }
}


export const CLOUD_BACKUP_FORMAT = "alsyed-supabase-cloud-export";
export const CLOUD_BACKUP_VERSION = 1;
export const MAX_CLOUD_BACKUP_SIZE = 50 * 1024 * 1024;

export function makeCloudBackup(data, business, now = new Date()) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Cloud backup data must be an object.");
  }
  if (!business || typeof business.id !== "string" || !business.id) {
    throw new Error("Cloud backup ke liye business identity zaroori hai.");
  }

  const entries = Object.entries(data);
  let totalRecords = 0;
  const recordCounts = {};

  for (const [table, rows] of entries) {
    if (!/^[a-z_]+$/.test(table) || !Array.isArray(rows)) {
      throw new Error("Cloud backup mein invalid table data mila.");
    }
    if (rows.some(row => !row || typeof row !== "object" || Array.isArray(row))) {
      throw new Error("Cloud backup mein invalid record mila.");
    }
    totalRecords += rows.length;
    recordCounts[table] = rows.length;
  }

  const backup = {
    app: "Al Syed Business Suite",
    format: CLOUD_BACKUP_FORMAT,
    version: CLOUD_BACKUP_VERSION,
    exportedAt: now.toISOString(),
    scope: "single-business",
    business,
    recordCounts,
    totalRecords,
    data,
    warnings: [
      "Supabase Auth accounts, passwords, and session tokens are not included.",
      "Supabase Storage files are not included.",
      "This is a cloud data export archive, not a one-click restore file.",
      "Tables are exported page by page; pause sales, purchases, and stock changes during export for the most consistent snapshot."
    ]
  };

  if (new TextEncoder().encode(JSON.stringify(backup)).length > MAX_CLOUD_BACKUP_SIZE) {
    throw new Error("Cloud backup 50 MB se bari hai. Business data ko chhote exports mein divide karna hoga.");
  }
  return backup;
}


/**
 * Read-only inspection of a validated browser-local backup.
 * This deliberately does not infer cloud table mappings or mutate any data.
 */
export function analyzeLegacyBackup(parsed) {
  const entries = validateBackup(parsed);
  const sections = entries.map(([key, serialized]) => {
    const value = JSON.parse(serialized);
    const isBranchScoped = key.startsWith(PREFIX + "branch_");
    const isArray = Array.isArray(value);
    const rows = isArray ? value : [];
    const ids = new Set();
    let duplicateStableIds = 0;
    let recordsWithoutStableId = 0;

    for (const row of rows) {
      const candidate = row && typeof row === "object"
        ? (row.id ?? row._id)
        : null;
      if (candidate === null || candidate === undefined || String(candidate).trim() === "") {
        recordsWithoutStableId += 1;
        continue;
      }
      const stableId = String(candidate);
      if (ids.has(stableId)) duplicateStableIds += 1;
      else ids.add(stableId);
    }

    return {
      key,
      shape: isArray ? "array" : value === null ? "null" : typeof value,
      recordCount: isArray ? rows.length : null,
      objectPropertyCount: !isArray && value && typeof value === "object"
        ? Object.keys(value).length
        : null,
      duplicateStableIds,
      recordsWithoutStableId: isArray ? recordsWithoutStableId : null,
      branchScoped: isBranchScoped,
      legacyUnscoped: !isBranchScoped
    };
  });

  return {
    exportedAt: parsed.exportedAt,
    sectionCount: sections.length,
    arraySectionCount: sections.filter(section => section.shape === "array").length,
    totalArrayRecords: sections.reduce((sum, section) => sum + (section.recordCount || 0), 0),
    duplicateStableIds: sections.reduce((sum, section) => sum + section.duplicateStableIds, 0),
    recordsWithoutStableId: sections.reduce((sum, section) => sum + (section.recordsWithoutStableId || 0), 0),
    branchScopedSections: sections.filter(section => section.branchScoped).length,
    legacyUnscopedSections: sections.filter(section => section.legacyUnscoped).length,
    sections,
    warnings: [
      "Read-only inspection only: no localStorage or Supabase records were changed.",
      "A local backup is not a cloud import file; no automatic table mapping was attempted.",
      "Duplicate ID and missing ID counts are review indicators, not proof of duplicate business records.",
      "Branch identity and financial/stock reconciliation require owner review before any migration."
    ]
  };
}


const LEGACY_IMPORT_TARGETS = Object.freeze({
  products: {
    target: "Products",
    kind: "inventory",
    note: "Verify item IDs, item-code/barcode/SKU uniqueness, category links and branch stock before any import."
  },
  categories: {
    target: "Product Categories",
    kind: "inventory",
    note: "Verify category ownership, duplicate names and every linked product category."
  },
  customers: {
    target: "Customers",
    kind: "master",
    note: "Verify customer identity, phone-number duplicates and sale references."
  },
  suppliers: {
    target: "Suppliers",
    kind: "master",
    note: "Verify supplier identity, phone-number duplicates and purchase references."
  },
  sales: {
    target: "Sales, Sale Items, Payment Events and Cash Ledger",
    kind: "financial",
    note: "Reconcile invoice totals, line items, discounts, receipts, dues, cash movements and stock before import."
  },
  purchases: {
    target: "Purchases, Purchase Items and Supplier Allocations",
    kind: "financial",
    note: "Reconcile purchase totals, line items, supplier balances, payment allocations and stock before import."
  },
  supplier_payments: {
    target: "Supplier Payment Events and Allocations",
    kind: "financial",
    note: "Match each payment to its supplier and purchase allocations; reconcile the cash/bank ledger."
  },
  expenses: {
    target: "Expenses and Cash Ledger",
    kind: "financial",
    note: "Verify expense categories, dates, payment methods and corresponding cash-ledger entries."
  },
  sales_returns: {
    target: "Sales Returns, Refund Events and Stock Movements",
    kind: "financial",
    note: "Match each return to its original invoice; reconcile refund amount, damaged quantity and restocked quantity."
  },
  sales_exchanges: {
    target: "Sales Exchanges, Replacement Sales and Stock Movements",
    kind: "financial",
    note: "Match original and replacement items; reconcile price differences, payments and both stock movements."
  },
  customer_credits: {
    target: "Customer Store Credits and Credit Transactions",
    kind: "financial",
    note: "Reconcile issued balance, redemptions, expiry/status and the linked customer/invoice before import."
  },
  stock_movements: {
    target: "Stock Movements",
    kind: "inventory",
    note: "Reconcile opening stock and all sale, purchase, return, exchange and adjustment movements."
  },
  business_settings: {
    target: "Business Settings",
    kind: "settings",
    note: "Review which settings are business-wide and compare them with the current cloud business settings."
  },
  invoice_settings: {
    target: "Invoice and Print Settings",
    kind: "settings",
    note: "Review print/layout preferences separately; do not overwrite current business settings automatically."
  }
});

function getLegacySectionIdentity(key) {
  const branchPrefix = PREFIX + "branch_";
  if (key.startsWith(branchPrefix)) {
    const remainder = key.slice(branchPrefix.length);
    const separator = remainder.indexOf("_");
    if (separator > 0 && separator < remainder.length - 1) {
      return {
        section: remainder.slice(separator + 1),
        branchId: remainder.slice(0, separator),
        scope: "branch"
      };
    }
    return { section: remainder, branchId: "", scope: "branch" };
  }
  return {
    section: key.slice(PREFIX.length),
    branchId: "",
    scope: "legacy-unscoped"
  };
}

/**
 * Build a read-only, schema-aware migration preview for an older browser backup.
 * This intentionally produces candidate destinations and reconciliation blockers,
 * not database-ready rows. No import or data mutation is performed.
 */
export function buildLegacyImportPlan(parsed) {
  const entries = validateBackup(parsed);
  const sections = entries.map(([key, serialized]) => {
    const identity = getLegacySectionIdentity(key);
    const mapping = LEGACY_IMPORT_TARGETS[identity.section] || null;
    const value = JSON.parse(serialized);
    const rows = Array.isArray(value) ? value : [];
    const ids = new Set();
    let duplicateStableIds = 0;
    let recordsWithoutStableId = 0;

    for (const row of rows) {
      const candidate = row && typeof row === "object"
        ? (row.id ?? row._id)
        : null;
      if (candidate === null || candidate === undefined || String(candidate).trim() === "") {
        recordsWithoutStableId += 1;
      } else {
        const id = String(candidate);
        if (ids.has(id)) duplicateStableIds += 1;
        else ids.add(id);
      }
    }

    const reviewItems = [];
    if (!mapping) {
      reviewItems.push("No verified destination mapping exists for this section.");
    } else {
      reviewItems.push(mapping.note);
    }
    if (duplicateStableIds > 0) {
      reviewItems.push(`${duplicateStableIds} duplicate stable ID(s) must be resolved.`);
    }
    if (recordsWithoutStableId > 0) {
      reviewItems.push(`${recordsWithoutStableId} record(s) have no stable ID and need identity matching.`);
    }
    if (identity.scope === "branch") {
      reviewItems.push(identity.branchId
        ? `Confirm source branch "${identity.branchId}" maps to the intended active cloud branch.`
        : "Source branch ID could not be parsed; branch assignment is blocked.");
    } else if (mapping && mapping.kind !== "settings") {
      reviewItems.push("Legacy unscoped records must be explicitly assigned to a cloud branch; default-branch adoption is not assumed.");
    }
    if (mapping?.kind === "financial") {
      reviewItems.push("Financial import is blocked until invoice/payment/cash and stock reconciliation is approved.");
    }
    if (mapping?.kind === "settings") {
      reviewItems.push("Settings import is blocked until business-wide versus device-local scope is confirmed.");
    }

    const hasIdentityConflicts = duplicateStableIds > 0 || recordsWithoutStableId > 0;
    const status = !mapping
      ? "manual-review"
      : hasIdentityConflicts
        ? "blocked"
        : mapping.kind === "financial" || mapping.kind === "settings"
          ? "reconciliation-required"
          : "branch-review";

    return {
      sourceKey: key,
      section: identity.section,
      sourceScope: identity.scope,
      sourceBranchId: identity.branchId || null,
      candidateTarget: mapping?.target || "Manual review — no automatic target",
      kind: mapping?.kind || "unknown",
      recordCount: Array.isArray(value) ? rows.length : null,
      duplicateStableIds,
      recordsWithoutStableId: Array.isArray(value) ? recordsWithoutStableId : null,
      status,
      reviewItems,
      importAllowed: false
    };
  });

  return {
    sectionCount: sections.length,
    mappedSectionCount: sections.filter(section => section.kind !== "unknown").length,
    unmappedSectionCount: sections.filter(section => section.kind === "unknown").length,
    blockedSectionCount: sections.filter(section => section.status === "blocked").length,
    financialSectionCount: sections.filter(section => section.kind === "financial").length,
    totalArrayRecords: sections.reduce((sum, section) => sum + (section.recordCount || 0), 0),
    importAllowed: false,
    sections,
    warnings: [
      "Dry-run only: this plan does not create, update, delete or overwrite localStorage or Supabase records.",
      "Candidate destinations are not approved import mappings; field transformation and foreign-key matching still require a controlled test.",
      "Unscoped records are not automatically assigned to the default branch.",
      "Sales, purchases, payments, returns, exchanges, expenses, credits and stock require reconciliation before migration.",
      "Login users, passwords and session tokens are protected and are not included in business backups."
    ]
  };
}

/**
 * Read-only integrity inspection for a Supabase cloud export archive.
 * It validates archive metadata and row shape, then reports duplicate IDs
 * and business_id mismatches without attempting table mapping or restore.
 */
export function analyzeCloudBackup(parsed) {
  if (
    !parsed ||
    parsed.app !== "Al Syed Business Suite" ||
    parsed.format !== CLOUD_BACKUP_FORMAT ||
    parsed.version !== CLOUD_BACKUP_VERSION ||
    typeof parsed.exportedAt !== "string" ||
    Number.isNaN(Date.parse(parsed.exportedAt)) ||
    parsed.scope !== "single-business" ||
    !parsed.business ||
    typeof parsed.business.id !== "string" ||
    !parsed.business.id ||
    !parsed.data ||
    typeof parsed.data !== "object" ||
    Array.isArray(parsed.data) ||
    !parsed.recordCounts ||
    typeof parsed.recordCounts !== "object" ||
    Array.isArray(parsed.recordCounts) ||
    !Number.isSafeInteger(parsed.totalRecords) ||
    parsed.totalRecords < 0
  ) {
    throw new Error("Cloud backup format ya business identity valid nahi hai.");
  }

  const entries = Object.entries(parsed.data);
  if (entries.length > MAX_BACKUP_KEYS) {
    throw new Error("Cloud backup mein bohat zyada tables hain.");
  }
  const expectedNames = new Set(entries.map(([name]) => name));
  if (Object.keys(parsed.recordCounts).length !== entries.length ||
      Object.keys(parsed.recordCounts).some(name => !expectedNames.has(name))) {
    throw new Error("Cloud backup table-count manifest data se match nahi karta.");
  }

  let totalRecords = 0;
  let duplicateStableIds = 0;
  let recordsWithoutStableId = 0;
  let businessIdMismatches = 0;
  const tables = [];

  for (const [name, rows] of entries) {
    if (!/^[a-z_]+$/.test(name) || !Array.isArray(rows)) {
      throw new Error("Cloud backup mein invalid table ya rows format mila.");
    }
    if (rows.some(row => !row || typeof row !== "object" || Array.isArray(row))) {
      throw new Error("Cloud backup mein invalid record mila.");
    }
    if (!Number.isSafeInteger(parsed.recordCounts[name]) || parsed.recordCounts[name] !== rows.length) {
      throw new Error("Cloud backup ka record-count manifest " + name + " table se match nahi karta.");
    }

    const ids = new Set();
    let tableDuplicates = 0;
    let tableMissingIds = 0;
    let tableBusinessMismatches = 0;
    for (const row of rows) {
      // Some exported tables use composite primary keys rather than an id column.
      // branch_memberships is keyed by (branch_id, user_id); counting user_id
      // alone would incorrectly flag staff assigned to multiple branches.
      const compositeKey = name === "branch_memberships" && row.branch_id && row.user_id
        ? `${String(row.branch_id)}:${String(row.user_id)}`
        : null;
      const id = row.id ?? compositeKey ?? null;
      if (id === null || id === undefined || String(id).trim() === "") {
        tableMissingIds += 1;
      } else {
        const stableId = String(id);
        if (ids.has(stableId)) tableDuplicates += 1;
        else ids.add(stableId);
      }
      if (Object.hasOwn(row, "business_id") &&
          row.business_id !== null &&
          row.business_id !== parsed.business.id) {
        tableBusinessMismatches += 1;
      }
    }

    totalRecords += rows.length;
    duplicateStableIds += tableDuplicates;
    recordsWithoutStableId += tableMissingIds;
    businessIdMismatches += tableBusinessMismatches;
    tables.push({
      name,
      recordCount: rows.length,
      duplicateStableIds: tableDuplicates,
      recordsWithoutStableId: tableMissingIds,
      businessIdMismatches: tableBusinessMismatches
    });
  }

  if (totalRecords !== parsed.totalRecords) {
    throw new Error("Cloud backup total record count manifest se match nahi karta.");
  }

  const warnings = [
    "Read-only inspection only: no Supabase or browser business records were changed.",
    "This archive is not a one-click restore file; no database writes or automatic table mapping were attempted.",
    "Auth accounts, passwords, Supabase Storage files, and secrets are not included.",
    "A clean integrity report does not verify foreign keys, stock/cash reconciliation, or restore compatibility."
  ];
  if (duplicateStableIds) warnings.push("Duplicate IDs mile hain; restore se pehle affected tables ki owner review zaroori hai.");
  if (recordsWithoutStableId) warnings.push("Kuch rows mein stable ID nahi; unki identity manually verify karni hogi.");
  if (businessIdMismatches) warnings.push("Kuch rows ka business_id archive ke selected business se match nahi karta.");

  return {
    businessId: parsed.business.id,
    businessName: String(parsed.business.name || "Unnamed business"),
    exportedAt: parsed.exportedAt,
    tableCount: tables.length,
    totalRecords,
    duplicateStableIds,
    recordsWithoutStableId,
    businessIdMismatches,
    tables,
    warnings
  };
}
