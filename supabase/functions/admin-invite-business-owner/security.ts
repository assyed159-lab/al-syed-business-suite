export type OwnerInviteInput = {
  email: string;
  ownerName: string;
  businessName: string;
};

export function validateOwnerInviteInput(value: unknown): OwnerInviteInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const email = String(input.email ?? "").trim().toLowerCase();
  const ownerName = String(input.ownerName ?? "").trim();
  const businessName = String(input.businessName ?? "").trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (ownerName.length < 2 || ownerName.length > 120) return null;
  if (businessName.length < 2 || businessName.length > 120) return null;
  return { email, ownerName, businessName };
}

export function hasTrustedPlatformAdminClaim(user: unknown): boolean {
  if (!user || typeof user !== "object") return false;
  const appMetadata = (user as { app_metadata?: unknown }).app_metadata;
  if (!appMetadata || typeof appMetadata !== "object") return false;
  return (appMetadata as Record<string, unknown>).platform_admin === true;
}
