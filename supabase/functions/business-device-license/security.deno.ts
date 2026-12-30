import { hasTrustedPlatformAdminClaim, validateDeviceRequest } from "./security.ts";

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
