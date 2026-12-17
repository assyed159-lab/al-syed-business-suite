
const PREFIX = "alsyed_suite_";

// These keys must never be deleted by business-data cleanup.
const PROTECTED_KEYS = new Set([
  "alsyed_suite_users",
  "alsyed_suite_session",
  "alsyed_suite_supabase_session"
]);

export function saveData(key, data) {
  try {
    localStorage.setItem(
      PREFIX + key,
      JSON.stringify(data)
    );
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
