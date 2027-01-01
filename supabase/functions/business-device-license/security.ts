export type DeviceAction = "enroll" | "list" | "revoke";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateDeviceRequest(value: unknown): {
  action: DeviceAction; businessId: string; deviceId?: string; deviceName?: string;
} | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const action = input.action;
  const businessId = String(input.businessId ?? "").trim();
  if (!uuidPattern.test(businessId) || !["enroll", "list", "revoke"].includes(String(action))) return null;
  if (action === "enroll") {
    const deviceId = String(input.deviceId ?? "").trim();
    const deviceName = String(input.deviceName ?? "Web browser").trim();
    if (!uuidPattern.test(deviceId) || deviceName.length < 2 || deviceName.length > 80) return null;
    return { action: "enroll", businessId, deviceId, deviceName };
  }
  if (action === "revoke") {
    const deviceId = String(input.deviceId ?? "").trim();
    if (!uuidPattern.test(deviceId)) return null;
    return { action: "revoke", businessId, deviceId };
  }
  return { action: "list", businessId };
}

export function hasTrustedPlatformAdminClaim(user: unknown): boolean {
  if (!user || typeof user !== "object") return false;
  const metadata = (user as { app_metadata?: unknown }).app_metadata;
  return Boolean(metadata && typeof metadata === "object" &&
    (metadata as Record<string, unknown>).platform_admin === true);
}

export function shouldReleaseNewDeviceSlotAfterTokenFailure(activation: unknown): boolean {
  if (!activation || typeof activation !== "object") return false;
  return (activation as Record<string, unknown>).reused === false;
}

export async function deriveDeviceToken(secret: string, businessId: string, deviceId: string, userId: string): Promise<string> {
  if (secret.length < 32) throw new Error("Device token secret must contain at least 32 characters.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const message = new TextEncoder().encode(`${businessId}:${deviceId}:${userId}`);
  const signature = await crypto.subtle.sign("HMAC", key, message);
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
