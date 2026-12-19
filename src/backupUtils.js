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
  return {
    app: "Al Syed Business Suite",
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data
  };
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
 * localStorage has no multi-key transaction API, so writes are staged first,
 * stale keys are removed only after all incoming values have been written,
 * and the prior business data is restored if any operation fails.
 */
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
