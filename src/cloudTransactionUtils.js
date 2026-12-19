const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateCloudTransactionInput({ businessId, idempotencyKey, payload, session }) {
  if (!UUID_PATTERN.test(String(businessId || ""))) {
    throw new Error("Cloud transaction ke liye valid business select karein.");
  }
  if (businessId !== session?.business_id) {
    throw new Error("Cloud transaction selected business current login se match nahi karta.");
  }
  if (!UUID_PATTERN.test(String(idempotencyKey || ""))) {
    throw new Error("Transaction retry key valid UUID honi chahiye.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Cloud transaction payload durust nahi.");
  }
  if (!session?.access_token || !session?.business_id || !session?.user?.id || session.offline === true) {
    throw new Error("Cloud transaction ke liye online Supabase login zaroori hai.");
  }
  return true;
}

/**
 * Create one stable UUID per intended transaction.
 * Call once when the user starts a new checkout/purchase and retain the
 * returned value unchanged for retries of that same operation.
 */
export function createCloudIdempotencyKey(cryptoApi = globalThis.crypto) {
  if (typeof cryptoApi?.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }

  if (typeof cryptoApi?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0"));
    return [
      hex.slice(0, 4).join(""),
      hex.slice(4, 6).join(""),
      hex.slice(6, 8).join(""),
      hex.slice(8, 10).join(""),
      hex.slice(10, 16).join("")
    ].join("-");
  }

  throw new Error("Secure transaction key generate nahi ho saki. Updated browser use karein.");
}
