const PREFIX = "alsyed_suite_";

// These keys must never be deleted by business-data cleanup.
const PROTECTED_KEYS = new Set([
  "alsyed_suite_users",
  "alsyed_suite_session",
  "alsyed_suite_supabase_session",
  "alsyed_suite_local_recovery_journal"
]);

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
    !PROTECTED_KEYS.has(key)
  );

  keysToDelete.forEach(key => {
    localStorage.removeItem(key);
  });

  return keysToDelete.length;
}


/**
 * Branch-scoped business records. Existing records are adopted by the
 * default branch on first read; other branches start with an empty dataset.
 */
function branchStorageKey(key, branchId) {
  return `${PREFIX}branch_${branchId}_${key}`;
}

export function getBranchData(key, branchId, fallback = [], isDefaultBranch = false) {
  if (!branchId) return getData(key, fallback);
  try {
    const scopedKey = branchStorageKey(key, branchId);
    const scoped = localStorage.getItem(scopedKey);
    if (scoped !== null) return JSON.parse(scoped);
    if (isDefaultBranch) {
      const legacy = localStorage.getItem(PREFIX + key);
      if (legacy !== null) {
        localStorage.setItem(scopedKey, legacy);
        recordLocalChange(`branch:${branchId}:${key}:legacy-import`, legacy);
        return JSON.parse(legacy);
      }
    }
    return fallback;
  } catch (error) {
    console.error("Branch data read failed:", error);
    return fallback;
  }
}

export function saveBranchData(key, branchId, data) {
  if (!branchId) return saveData(key, data);
  try {
    const serialized = JSON.stringify(data);
    localStorage.setItem(branchStorageKey(key, branchId), serialized);
    recordLocalChange(`branch:${branchId}:${key}`, serialized);
    return true;
  } catch (error) {
    console.error("Branch data save failed:", error);
    return false;
  }
}
