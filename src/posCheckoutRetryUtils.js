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
