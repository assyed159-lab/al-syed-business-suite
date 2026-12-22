const RETRY_KEY_PREFIX = "alsyed_suite_idempotency_v1:";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function hashFingerprint(value) {
  const seeds = [2166136261, 2246822519, 3266489917, 668265263];
  return seeds.map(seed => {
    let hash = seed >>> 0;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }).join("");
}

function getStorageKey(scope, fingerprint) {
  return RETRY_KEY_PREFIX + hashFingerprint(JSON.stringify([scope, fingerprint]));
}

/**
 * Persist only an opaque payload fingerprint and UUID, never the cash form values.
 * This lets an uncertain request reuse its server idempotency key after a reload.
 */
export function getOrCreatePersistentIdempotencyKey(storage, scope, fingerprint, createKey) {
  if (typeof createKey !== "function") throw new Error("An idempotency key generator is required.");
  const storageKey = getStorageKey(scope, fingerprint);
  if (storage && typeof storage.getItem === "function") {
    try {
      const saved = JSON.parse(storage.getItem(storageKey) || "null");
      if (saved && UUID_PATTERN.test(String(saved.key || ""))) {
        return saved.key;
      }
      if (saved !== null) storage.removeItem(storageKey);
    } catch {
      try { storage.removeItem(storageKey); } catch {}
    }
  }

  const key = createKey();
  if (!UUID_PATTERN.test(String(key || ""))) throw new Error("Generated idempotency key is invalid.");
  if (storage && typeof storage.setItem === "function") {
    try { storage.setItem(storageKey, JSON.stringify({ key })); } catch {}
  }
  return key;
}

export function clearPersistentIdempotencyKey(storage, scope, fingerprint) {
  if (!storage || typeof storage.removeItem !== "function") return;
  try { storage.removeItem(getStorageKey(scope, fingerprint)); } catch {}
}
