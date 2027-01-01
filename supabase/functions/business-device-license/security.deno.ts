import { deriveDeviceToken, hasTrustedPlatformAdminClaim, shouldReleaseNewDeviceSlotAfterTokenFailure, validateDeviceRequest } from "./security.ts";

const businessId = "60000000-0000-4000-8000-000000000001";
const deviceId = "60000000-0000-4000-8000-000000000002";

Deno.test("accepts a valid device enrollment", () => {
  const result = validateDeviceRequest({ action: "enroll", businessId, deviceId, deviceName: "Office laptop" });
  if (result?.action !== "enroll" || result.deviceId !== deviceId) throw new Error("Valid enrollment rejected.");
});

Deno.test("rejects malformed IDs, unsupported actions and oversized names", () => {
  const cases = [
    null, [], { action: "enroll", businessId, deviceId: "bad" },
    { action: "enroll", businessId, deviceId, deviceName: "x".repeat(81) },
    { action: "delete", businessId }, { action: "list", businessId: "bad" },
    { action: "revoke", businessId, deviceId: "not-a-uuid" },
  ];
  for (const value of cases) if (validateDeviceRequest(value)) throw new Error("Invalid device request accepted.");
});

Deno.test("accepts only a server-issued platform-admin claim", () => {
  if (!hasTrustedPlatformAdminClaim({ app_metadata: { platform_admin: true } })) throw new Error("Trusted admin claim rejected.");
  if (hasTrustedPlatformAdminClaim({ user_metadata: { platform_admin: true } })) throw new Error("User metadata incorrectly trusted.");
  if (hasTrustedPlatformAdminClaim({ app_metadata: { platform_admin: "true" } })) throw new Error("Non-boolean admin claim incorrectly trusted.");
});

Deno.test("releases only a newly allocated device slot after token persistence fails", () => {
  if (!shouldReleaseNewDeviceSlotAfterTokenFailure({ reused: false })) throw new Error("New slot rollback was not selected.");
  if (shouldReleaseNewDeviceSlotAfterTokenFailure({ reused: true })) throw new Error("Existing shared slot would be incorrectly released.");
  if (shouldReleaseNewDeviceSlotAfterTokenFailure(null)) throw new Error("Unknown activation state must not revoke a slot.");
});

Deno.test("derives a stable token bound to the shop, installation and user", async () => {
  const secret = "server-only-device-token-secret-32-chars-minimum";
  const first = await deriveDeviceToken(secret, businessId, deviceId, "60000000-0000-4000-8000-000000000003");
  const retry = await deriveDeviceToken(secret, businessId, deviceId, "60000000-0000-4000-8000-000000000003");
  const otherUser = await deriveDeviceToken(secret, businessId, deviceId, "60000000-0000-4000-8000-000000000004");
  const otherShop = await deriveDeviceToken(secret, "60000000-0000-4000-8000-000000000005", deviceId, "60000000-0000-4000-8000-000000000003");
  if (first !== retry || first.length !== 64 || first === otherUser || first === otherShop) {
    throw new Error("Device token is not deterministic and correctly scoped.");
  }
});
