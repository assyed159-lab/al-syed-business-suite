export type ExistingOwnerProvisionInput = {
  requestId: string;
  email: string;
  ownerName: string;
  businessName: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateExistingOwnerProvisionInput(value: unknown): ExistingOwnerProvisionInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const requestId = String(input.requestId ?? "").trim();
  const email = String(input.email ?? "").trim().toLowerCase();
  const ownerName = String(input.ownerName ?? "").trim();
  const businessName = String(input.businessName ?? "").trim();
  if (!UUID.test(requestId)) return null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (ownerName.length < 2 || ownerName.length > 120) return null;
  if (businessName.length < 2 || businessName.length > 120) return null;
  return { requestId, email, ownerName, businessName };
}

export function hasTrustedPlatformAdminClaim(user: unknown): boolean {
  if (!user || typeof user !== "object") return false;
  const appMetadata = (user as { app_metadata?: unknown }).app_metadata;
  if (!appMetadata || typeof appMetadata !== "object") return false;
  return (appMetadata as Record<string, unknown>).platform_admin === true;
}
