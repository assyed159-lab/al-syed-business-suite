import test from "node:test";
import assert from "node:assert/strict";
import { grantPlatformAdmin, validateBootstrapTarget } from "../scripts/grant-platform-admin.mjs";

const user = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  email: "owner@example.com",
  email_confirmed_at: "2026-12-17T08:38:29Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { platform_admin: true },
};
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-secret",
  PLATFORM_ADMIN_USER_ID: user.id,
  PLATFORM_ADMIN_EXPECTED_EMAIL: "OWNER@example.com",
};

test("requires explicit owner confirmation before any Auth mutation", async () => {
  let calls = 0;
  await assert.rejects(
    grantPlatformAdmin({ env, args: [], fetchImpl: async () => { calls += 1; } }),
    /Refusing to change Auth metadata/
  );
  assert.equal(calls, 0);
});

test("does not trust user-editable user_metadata as platform-admin authority", () => {
  assert.equal(validateBootstrapTarget(user, user.id, "owner@example.com"), false);
});

test("rejects mismatched account identity and unconfirmed email", () => {
  assert.throws(() => validateBootstrapTarget(user, "123e4567-e89b-42d3-a456-426614174001", "owner@example.com"), /different account/);
  assert.throws(() => validateBootstrapTarget({ ...user, email_confirmed_at: null }, user.id, "owner@example.com"), /must be confirmed/);
  assert.throws(() => validateBootstrapTarget(user, user.id, "attacker@example.com"), /does not match/);
});

test("grants only immutable app_metadata, preserves existing values, and verifies the result", async () => {
  let stored = structuredClone(user);
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (!options.method) return new Response(JSON.stringify({ user: stored }), { status: 200 });
    stored = { ...stored, app_metadata: JSON.parse(options.body).app_metadata };
    return new Response(JSON.stringify({ user: stored }), { status: 200 });
  };
  const result = await grantPlatformAdmin({ env, args: ["--confirm-platform-admin-bootstrap"], fetchImpl });
  assert.equal(result.changed, true);
  assert.equal(stored.app_metadata.platform_admin, true);
  assert.equal(stored.app_metadata.provider, "email");
  assert.equal(stored.user_metadata.platform_admin, true);
  assert.equal(calls.length, 3);
  assert.equal(calls[1].options.method, "PUT");
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    app_metadata: { provider: "email", providers: ["email"], platform_admin: true },
  });
});

test("is idempotent for the already-authorized account", async () => {
  const already = { ...user, app_metadata: { ...user.app_metadata, platform_admin: true } };
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response(JSON.stringify({ user: already }), { status: 200 });
  };
  const result = await grantPlatformAdmin({ env, args: ["--confirm-platform-admin-bootstrap"], fetchImpl });
  assert.equal(result.changed, false);
  assert.equal(calls, 1);
});
