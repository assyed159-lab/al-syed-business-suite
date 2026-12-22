const PREFIX = "alsyed_suite_";

// These keys must never be deleted by business-data cleanup.
const PROTECTED_KEYS = new Set([
  "alsyed_suite_users",
  "alsyed_suite_session",
  "alsyed_suite_supabase_session",
  "alsyed_suite_local_recovery_journal"
]);

// Device identity and preferences must survive business-data cleanup.
// These values belong to the browser/device, not the branch's records.
const DEVICE_LOCAL_KEYS = new Set([
  "alsyed_suite_selected_branch",
  "alsyed_suite_invoice_settings"
]);

function isDeviceLocalKey(key) {
  return DEVICE_LOCAL_KEYS.has(key) || key.startsWith("alsyed_suite_device_");
}

const JOURNAL_KEY = PREFIX + "local_recovery_journal";
const MAX_JOURNAL_ENTRIES = 100;

function recordLocalChange(key, serialized) {
  try {
    const existing = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]");
    const journal = Array.isArray(existing) ? existing : [];
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      key,
      savedAt: new Date().toISOString(),
      bytes: serialized.length
    };

    // Keep a bounded audit trail; actual business data remains in its own key.
    journal.push(entry);
    localStorage.setItem(JOURNAL_KEY, JSON.stringify(journal.slice(-MAX_JOURNAL_ENTRIES)));
  } catch (error) {
    // Journal failure must not undo a successfully saved business record.
    console.warn("Local recovery journal could not be updated:", error);
  }
}

export function saveData(key, data) {
  try {
    const serialized = JSON.stringify(data);
    if (typeof serialized !== "string") {
      throw new Error("Business record data must be valid JSON.");
    }
    localStorage.setItem(PREFIX + key, serialized);
    recordLocalChange(key, serialized);
    return true;
  } catch (error) {
    console.error("Save failed:", error);
    return false;
  }
}

export function getData(key, fallback = []) {
  try {
    const saved = localStorage.getItem(PREFIX + key);
    return saved ? JSON.parse(saved) : fallback;
  } catch (error) {
    console.error("Read failed:", error);
    return fallback;
  }
}

export function getLocalRecoveryJournal() {
  try {
    const saved = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch (error) {
    console.warn("Recovery journal read failed:", error);
    return [];
  }
}

export function deleteData(key) {
  const fullKey = PREFIX + key;

  if (PROTECTED_KEYS.has(fullKey)) {
    console.warn("Protected account data cannot be deleted.");
    return false;
  }

  localStorage.removeItem(fullKey);
  return true;
}

export function clearBusinessData() {
  const keysToDelete = Object.keys(localStorage).filter(key =>
    key.startsWith(PREFIX) &&
    !PROTECTED_KEYS.has(key) &&
    !isDeviceLocalKey(key)
  );

  keysToDelete.forEach(key => {
    localStorage.removeItem(key);
  });

  return keysToDelete.length;
}


/**
 * Branch-scoped business records.
 *
 * Legacy unscoped records are deliberately NOT adopted automatically. They
 * have no business identity, so assigning them to whichever business logs in
 * first could expose one shop's offline data to another shop. Legacy records
 * remain untouched and can be recovered through an owner-reviewed backup or
 * import flow.
 */
function branchStorageKey(key, branchId) {
  return `${PREFIX}branch_${branchId}_${key}`;
}

export function getBranchData(key, branchId, fallback = [], isDefaultBranch = false) {
  if (!branchId) return fallback;
  try {
    const scopedKey = branchStorageKey(key, branchId);
    const scoped = localStorage.getItem(scopedKey);
    if (scoped !== null) return JSON.parse(scoped);
    // Never auto-assign unscoped legacy data to a business or branch.
    // isDefaultBranch remains in the signature for backwards compatibility.
    return fallback;
  } catch (error) {
    console.error("Branch data read failed:", error);
    return fallback;
  }
}

export function saveBranchData(key, branchId, data) {
  if (!branchId) {
    console.warn("Branch-scoped business data requires a verified branch ID.");
    return false;
  }
  try {
    const serialized = JSON.stringify(data);
    if (typeof serialized !== "string") {
      throw new Error("Business record data must be valid JSON.");
    }
    localStorage.setItem(branchStorageKey(key, branchId), serialized);
    recordLocalChange(`branch:${branchId}:${key}`, serialized);
    return true;
  } catch (error) {
    console.error("Branch data save failed:", error);
    return false;
  }
}


/**
 * Save related business records as one guarded local operation.
 * If any write fails, previously written keys are restored to their snapshots.
 * This is a best-effort browser-storage transaction, not a replacement for a
 * server-side database transaction.
 */
export function saveBranchDataBatch(entries, branchId = "") {
  if (!branchId) {
    return { success: false, rollbackSucceeded: true, error: "A verified branch ID is required." };
  }
  if (!Array.isArray(entries) || entries.length === 0) {
    return { success: false, rollbackSucceeded: true, error: "No business records supplied." };
  }

  const prepared = [];
  const seen = new Set();

  try {
    for (const entry of entries) {
      if (!entry || typeof entry.key !== "string" || !entry.key.trim()) {
        throw new Error("Business record key is invalid.");
      }

      const recordKey = entry.key.trim();
      const storageKey = branchId
        ? branchStorageKey(recordKey, branchId)
        : PREFIX + recordKey;

      if (PROTECTED_KEYS.has(storageKey) || PROTECTED_KEYS.has(PREFIX + recordKey)) {
        throw new Error("Protected account data cannot be changed by a business transaction.");
      }
      if (seen.has(storageKey)) {
        throw new Error("A business transaction cannot write the same record twice.");
      }
      seen.add(storageKey);

      const serialized = JSON.stringify(entry.data);
      if (typeof serialized !== "string") {
        throw new Error("Business record data must be valid JSON.");
      }

      prepared.push({
        key: storageKey,
        journalKey: branchId ? `branch:${branchId}:${recordKey}` : recordKey,
        serialized
      });
    }
  } catch (error) {
    return {
      success: false,
      rollbackSucceeded: true,
      error: error.message || "Business records could not be prepared."
    };
  }

  let snapshots;
  try {
    snapshots = prepared.map(item => ({
      key: item.key,
      previous: localStorage.getItem(item.key)
    }));
  } catch (error) {
    return {
      success: false,
      rollbackSucceeded: true,
      error: error.message || "Existing business records could not be checked safely."
    };
  }
  let written = 0;

  try {
    for (const item of prepared) {
      localStorage.setItem(item.key, item.serialized);
      written += 1;
    }
  } catch (error) {
    let rollbackSucceeded = true;

    for (let index = written - 1; index >= 0; index -= 1) {
      const snapshot = snapshots[index];
      try {
        if (snapshot.previous === null) {
          localStorage.removeItem(snapshot.key);
        } else {
          localStorage.setItem(snapshot.key, snapshot.previous);
        }
      } catch (rollbackError) {
        rollbackSucceeded = false;
        console.error("Business transaction rollback failed:", rollbackError);
      }
    }

    return {
      success: false,
      rollbackSucceeded,
      error: error.message || "Business transaction could not be saved."
    };
  }

  prepared.forEach(item => recordLocalChange(item.journalKey, item.serialized));
  return { success: true, rollbackSucceeded: true, error: "" };
}
