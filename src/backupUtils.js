export const PREFIX = "alsyed_suite_";
export const BACKUP_FORMAT = "alsyed-business-backup";
export const BACKUP_VERSION = 1;
export const MAX_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_BACKUP_KEYS = 5000;
export const MAX_KEY_LENGTH = 240;
export const TRANSIENT_CACHE_PREFIXES = ["alsyed_suite_business_settings_"];

// Device/browser preferences and licensing identity must never move through
// business backups or legacy recovery archives.
export const DEVICE_LOCAL_KEYS = new Set([
  "alsyed_suite_selected_branch",
  "alsyed_suite_invoice_settings"
]);

export function isDeviceLocalKey(key) {
  return typeof key === "string" &&
    (DEVICE_LOCAL_KEYS.has(key) || key.startsWith("alsyed_suite_device_"));
}

export function isTransientCacheKey(key) {
  return typeof key === "string" && TRANSIENT_CACHE_PREFIXES.some(prefix => key.startsWith(prefix));
}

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
    !PROTECTED_KEYS.has(key) &&
    !isDeviceLocalKey(key) &&
    !isTransientCacheKey(key);
}

export function isLegacyRecoveryKey(key) {
  return typeof key === "string" &&
    key.startsWith(PREFIX) &&
    !key.startsWith(`${PREFIX}branch_`) &&
    !PROTECTED_KEYS.has(key) &&
    !isDeviceLocalKey(key) &&
    !isTransientCacheKey(key) &&
    key.length <= MAX_KEY_LENGTH;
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

export const LEGACY_RECOVERY_FORMAT = "alsyed-unassigned-legacy-recovery";
export const LEGACY_RECOVERY_VERSION = 1;

/**
 * Export old unscoped browser records without assigning them to a business.
 * The archive is evidence for an owner-reviewed recovery/import process only.
 */
export function collectLegacyRecoveryData(storage = globalThis.localStorage) {
  const data = {};
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!isLegacyRecoveryKey(key)) continue;
    const value = storage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return data;
}

export function makeLegacyRecoveryBackup(data, now = new Date()) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Legacy recovery data must be an object.");
  }
  const entries = Object.entries(data);
  if (entries.length > MAX_BACKUP_KEYS) {
    throw new Error("Legacy recovery archive mein bohat zyada records hain.");
  }
  for (const [key, value] of entries) {
    if (!isLegacyRecoveryKey(key) || typeof value !== "string") {
      throw new Error("Legacy recovery archive mein invalid ya protected data mila.");
    }
  }
  const backup = {
    app: "Al Syed Business Suite",
    format: LEGACY_RECOVERY_FORMAT,
    version: LEGACY_RECOVERY_VERSION,
    exportedAt: now.toISOString(),
    scope: "unassigned-legacy-local-data",
    requiresOwnerReview: true,
    recordCount: entries.length,
    data,
    warnings: [
      "Legacy records have no verified business or branch identity.",
      "This archive is not a restore file and must not be imported automatically.",
      "Review ownership and duplicates before any future manual import."
    ]
  };
  if (new TextEncoder().encode(JSON.stringify(backup)).length > MAX_FILE_SIZE) {
    throw new Error("Legacy recovery archive 20 MB se bari hai.");
  }
  return backup;
}

/**
 * Validate and preview an unassigned legacy archive without importing it.
 * Invalid JSON values are reported individually so the owner can see which
 * sections need manual attention; no storage or cloud writes occur here.
 */
export function validateLegacyRecoveryArchive(parsed) {
  if (
    !parsed ||
    parsed.app !== "Al Syed Business Suite" ||
    parsed.format !== LEGACY_RECOVERY_FORMAT ||
    parsed.version !== LEGACY_RECOVERY_VERSION ||
    typeof parsed.exportedAt !== "string" ||
    Number.isNaN(Date.parse(parsed.exportedAt)) ||
    parsed.scope !== "unassigned-legacy-local-data" ||
    parsed.requiresOwnerReview !== true ||
    !parsed.data ||
    typeof parsed.data !== "object" ||
    Array.isArray(parsed.data)
  ) {
    throw new Error("Legacy recovery archive format valid nahi hai.");
  }

  const entries = Object.entries(parsed.data);
  if (entries.length > MAX_BACKUP_KEYS) {
    throw new Error("Legacy recovery archive mein bohat zyada sections hain.");
  }

  const preview = entries.map(([key, rawValue]) => {
    if (!isLegacyRecoveryKey(key) || typeof rawValue !== "string") {
      throw new Error("Archive mein invalid ya protected data key mili.");
    }

    try {
      const value = JSON.parse(rawValue);
      const recordCount = Array.isArray(value)
        ? value.length
        : value && typeof value === "object"
        ? 1
        : value === null
        ? 0
        : 1;
      return {
        key,
        validJson: true,
        dataType: Array.isArray(value) ? "array" : value === null ? "null" : typeof value,
        recordCount
      };
    } catch {
      return {
        key,
        validJson: false,
        dataType: "invalid-json",
        recordCount: null
      };
    }
  });

  const normalized = JSON.stringify(parsed);
  if (new TextEncoder().encode(normalized).length > MAX_FILE_SIZE) {
    throw new Error("Legacy recovery archive 20 MB se bari hai.");
  }

  return {
    exportedAt: parsed.exportedAt,
    sectionCount: preview.length,
    validSections: preview.filter(item => item.validJson).length,
    invalidSections: preview.filter(item => !item.validJson).length,
    preview
  };
}
