// Keep the first submitted checkout request immutable until its outcome is confirmed.
export function createPosCheckoutSnapshot(payload, idempotencyKey) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("Checkout payload must be an object.");
  }
  if (typeof idempotencyKey !== "string" || !idempotencyKey.trim()) {
    throw new TypeError("Checkout idempotency key is required.");
  }
  return Object.freeze({
    idempotencyKey,
    payload: JSON.parse(JSON.stringify(payload))
  });
}

export function matchesPosCheckoutSnapshot(payload, snapshot) {
  if (!snapshot || !snapshot.payload) return false;
  return JSON.stringify(payload) === JSON.stringify(snapshot.payload);
}

export function persistPosCheckoutSnapshot(storage, context, snapshot) {
  if (!storage || typeof storage.setItem !== "function") return false;
  if (!context?.businessId || !context?.userId || !snapshot?.idempotencyKey || !snapshot?.payload) {
    throw new TypeError("Checkout recovery context is incomplete.");
  }
  const key = "alsyed_pos_pending_checkout_v1:" + context.businessId + ":" + context.userId;
  storage.setItem(key, JSON.stringify({
    businessId: String(context.businessId),
    userId: String(context.userId),
    idempotencyKey: snapshot.idempotencyKey,
    payload: snapshot.payload
  }));
  return true;
}

export function restorePosCheckoutSnapshot(storage, context) {
  if (!storage || typeof storage.getItem !== "function" || !context?.businessId || !context?.userId) return null;
  const key = "alsyed_pos_pending_checkout_v1:" + context.businessId + ":" + context.userId;
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw);
    if (String(saved.businessId) !== String(context.businessId) ||
        String(saved.userId) !== String(context.userId) ||
        typeof saved.idempotencyKey !== "string" || !saved.idempotencyKey ||
        !saved.payload || typeof saved.payload !== "object" ||
        String(saved.payload.branch_id || "") === "") return null;
    return Object.freeze({
      idempotencyKey: saved.idempotencyKey,
      payload: JSON.parse(JSON.stringify(saved.payload))
    });
  } catch {
    return null;
  }
}

export function clearPosCheckoutSnapshot(storage, context) {
  if (!storage || typeof storage.removeItem !== "function" || !context?.businessId || !context?.userId) return false;
  const key = "alsyed_pos_pending_checkout_v1:" + context.businessId + ":" + context.userId;
  storage.removeItem(key);
  return true;
}
