const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateCloudTransactionInput({ branchId, idempotencyKey, payload, session }) {
  if (!UUID_PATTERN.test(String(branchId || ""))) {
    throw new Error("Cloud transaction ke liye valid branch select karein.");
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
