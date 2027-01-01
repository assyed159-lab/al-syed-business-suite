export type ManualPaymentInput = {
  requestId: string;
  businessId: string;
  planCode: "basic" | "pro";
  amountPkr: number;
  paymentMethod: "cash" | "jazzcash" | "easypaisa" | "bank_transfer";
  paymentReference: string | null;
  durationDays: number;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateManualPaymentInput(value: unknown): ManualPaymentInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const requestId = String(input.requestId ?? "").trim();
  const businessId = String(input.businessId ?? "").trim();
  const planCode = input.planCode;
  const paymentMethod = input.paymentMethod;
  const amountPkr = input.amountPkr;
  const durationDays = input.durationDays;
  const paymentReference = String(input.paymentReference ?? "").trim();

  if (!uuidPattern.test(requestId) || !uuidPattern.test(businessId)) return null;
  if (planCode !== "basic" && planCode !== "pro") return null;
  if (typeof amountPkr !== "number" || !Number.isFinite(amountPkr)
      || amountPkr <= 0 || amountPkr > 100000000
      || !Number.isInteger(amountPkr * 100)) return null;
  if (!["cash", "jazzcash", "easypaisa", "bank_transfer"].includes(String(paymentMethod))) return null;
  if (!Number.isInteger(durationDays) || Number(durationDays) < 1 || Number(durationDays) > 3650) return null;
  if (paymentReference.length > 160) return null;
  if (paymentMethod !== "cash" && paymentReference.length < 3) return null;

  return {
    requestId,
    businessId,
    planCode,
    amountPkr,
    paymentMethod: paymentMethod as ManualPaymentInput["paymentMethod"],
    paymentReference: paymentReference || null,
    durationDays: Number(durationDays),
  };
}

export function hasTrustedPlatformAdminClaim(user: unknown): boolean {
  if (!user || typeof user !== "object") return false;
  const metadata = (user as { app_metadata?: unknown }).app_metadata;
  return Boolean(metadata && typeof metadata === "object"
    && (metadata as Record<string, unknown>).platform_admin === true);
}
