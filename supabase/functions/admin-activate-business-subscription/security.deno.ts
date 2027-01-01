import {
  hasTrustedPlatformAdminClaim,
  validateManualPaymentInput,
} from "./security.ts";

Deno.test("accepts a valid cash subscription approval", () => {
  const result = validateManualPaymentInput({
    requestId: "50000000-0000-4000-8000-000000000001",
    businessId: "40000000-0000-4000-8000-000000000001",
    planCode: "basic",
    amountPkr: 2500,
    paymentMethod: "cash",
    paymentReference: "",
    durationDays: 30,
  });
  if (!result || result.paymentReference !== null || result.durationDays !== 30) {
    throw new Error("Valid cash approval was rejected or normalized incorrectly.");
  }
});

Deno.test("requires references for digital payments and rejects unsafe values", () => {
  const base = {
    requestId: "50000000-0000-4000-8000-000000000001",
    businessId: "40000000-0000-4000-8000-000000000001",
    planCode: "pro",
    amountPkr: 1000,
    paymentMethod: "jazzcash",
    paymentReference: "",
    durationDays: 30,
  };
  const invalid = [
    { ...base, paymentReference: " " },
    { ...base, amountPkr: 0 },
    { ...base, amountPkr: 1000.123 },
    { ...base, amountPkr: 100000001 },
    { ...base, durationDays: 0 },
    { ...base, durationDays: 3651 },
    { ...base, businessId: "not-a-uuid" },
    { ...base, requestId: "not-a-uuid" },
    { ...base, planCode: "trial" },
    { ...base, paymentMethod: "crypto" },
    { ...base, paymentReference: "x".repeat(161) },
  ];
  for (const value of invalid) {
    if (validateManualPaymentInput(value) !== null) {
      throw new Error("Invalid manual payment payload was accepted.");
    }
  }
});

Deno.test("platform admin authorization accepts only trusted app_metadata", () => {
  if (!hasTrustedPlatformAdminClaim({ app_metadata: { platform_admin: true } })) {
    throw new Error("Trusted platform admin was rejected.");
  }
  for (const user of [
    { user_metadata: { platform_admin: true } },
    { app_metadata: { platform_admin: "true" } },
    { app_metadata: { platform_admin: false } },
    null,
  ]) {
    if (hasTrustedPlatformAdminClaim(user)) throw new Error("Untrusted admin claim was accepted.");
  }
});
