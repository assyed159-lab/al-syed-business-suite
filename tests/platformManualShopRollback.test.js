import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const edge = await readFile(new URL("../supabase/functions/review-subscription-payment/index.ts", import.meta.url), "utf8");
const manualShopTest = await readFile(new URL("../tests/platformSubscriptionReview.test.js", import.meta.url), "utf8");

test("manual shop provisioning reports rollback only after Auth confirms deletion", () => {
  const failure = edge.slice(
    edge.indexOf("if (!provisionResponse.ok || !(provisioned as { success?: boolean })?.success)"),
    edge.indexOf('if (action === "set_manual_shop_license")')
  );
  assert.match(failure, /let invitationRevoked = false/);
  assert.match(failure, /const rollbackResponse = await fetch/);
  assert.match(failure, /invitationRevoked = rollbackResponse\.ok/);
  assert.match(failure, /invitation_revoked: true/);
  assert.match(failure, /retry_requires_shop_list_check: true/);
  assert.match(failure, /invitation_revoked: false/);
  assert.match(failure, /manual_reconciliation_required: true/);
  assert.match(failure, /Do not retry this email yet/);
  assert.doesNotMatch(failure, /rolled back where possible/);
  assert.match(manualShopTest, /cash customer manual registration is platform-admin only/);
});

test("manual shop rollback cannot leak a successful provision response on database failure", () => {
  const failure = edge.slice(
    edge.indexOf("if (!provisionResponse.ok || !(provisioned as { success?: boolean })?.success)"),
    edge.indexOf('if (action === "set_manual_shop_license")')
  );
  assert.equal((failure.match(/return invitationRevoked\s*\?/g) || []).length, 1);
  assert.match(failure, /json\(\{[\s\S]*manual_reconciliation_required: true[\s\S]*\}, 502, origin\)/);
});
