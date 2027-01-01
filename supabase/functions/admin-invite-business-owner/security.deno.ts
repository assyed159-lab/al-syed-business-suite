import {
  hasTrustedPlatformAdminClaim,
  validateOwnerInviteInput,
} from "./security.ts";

Deno.test("normalizes a valid owner invitation", () => {
  const result = validateOwnerInviteInput({
    email: "  OWNER@EXAMPLE.COM ",
    ownerName: "Test Owner",
    businessName: "Test Shop",
  });
  if (!result || result.email !== "owner@example.com") {
    throw new Error("Valid owner invitation was not normalized.");
  }
});

Deno.test("rejects invalid and oversized owner invitation fields", () => {
  const cases = [
    null,
    [],
    { email: "not-an-email", ownerName: "Owner", businessName: "Shop" },
    { email: "owner@example.com", ownerName: "A", businessName: "Shop" },
    { email: "owner@example.com", ownerName: "Owner", businessName: "S" },
    { email: "owner@example.com", ownerName: "x".repeat(121), businessName: "Shop" },
    { email: "owner@example.com", ownerName: "Owner", businessName: "x".repeat(121) },
  ];
  for (const value of cases) {
    if (validateOwnerInviteInput(value) !== null) {
      throw new Error("Invalid owner invitation input was accepted.");
    }
  }
});

Deno.test("only trusted app_metadata grants platform admin", () => {
  if (!hasTrustedPlatformAdminClaim({ app_metadata: { platform_admin: true } })) {
    throw new Error("Trusted platform admin claim was rejected.");
  }
  const untrusted = [
    { user_metadata: { platform_admin: true } },
    { app_metadata: { platform_admin: "true" } },
    { app_metadata: { platform_admin: false } },
    {},
    null,
  ];
  for (const user of untrusted) {
    if (hasTrustedPlatformAdminClaim(user)) {
      throw new Error("Untrusted platform admin claim was accepted.");
    }
  }
});
