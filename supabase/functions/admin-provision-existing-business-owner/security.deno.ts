import {
  hasTrustedPlatformAdminClaim,
  validateExistingOwnerProvisionInput,
} from "./security.ts";

Deno.test("normalizes valid existing-owner shop provisioning request", () => {
  const result = validateExistingOwnerProvisionInput({
    requestId: "70000000-0000-4000-8000-000000000001",
    email: " Existing.Owner@Example.com ",
    ownerName: "Existing Owner",
    businessName: "Cash Customer Shop",
  });
  if (!result || result.email !== "existing.owner@example.com") {
    throw new Error("Valid provisioning request was not normalized.");
  }
});

Deno.test("rejects invalid UUID, email and owner/shop fields", () => {
  const valid = {
    requestId: "70000000-0000-4000-8000-000000000001",
    email: "owner@example.com",
    ownerName: "Existing Owner",
    businessName: "Cash Customer Shop",
  };
  const cases = [
    null, [], { ...valid, requestId: "not-a-uuid" },
    { ...valid, email: "not-an-email" },
    { ...valid, ownerName: "A" },
    { ...valid, businessName: "S" },
    { ...valid, ownerName: "x".repeat(121) },
    { ...valid, businessName: "x".repeat(121) },
  ];
  for (const value of cases) {
    if (validateExistingOwnerProvisionInput(value) !== null) {
      throw new Error("Invalid provisioning request was accepted.");
    }
  }
});

Deno.test("only trusted app_metadata grants platform admin", () => {
  if (!hasTrustedPlatformAdminClaim({ app_metadata: { platform_admin: true } })) {
    throw new Error("Trusted platform admin claim was rejected.");
  }
  for (const user of [
    { user_metadata: { platform_admin: true } },
    { app_metadata: { platform_admin: "true" } },
    { app_metadata: { platform_admin: false } },
    {},
    null,
  ]) {
    if (hasTrustedPlatformAdminClaim(user)) throw new Error("Untrusted platform admin claim was accepted.");
  }
});
