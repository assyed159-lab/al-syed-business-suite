import test from "node:test";
import assert from "node:assert/strict";
import { parseSupabaseAuthRedirect } from "../src/authRedirectUtils.js";

test("Supabase invitation callback extracts tokens and invitation type", () => {
  assert.deepEqual(parseSupabaseAuthRedirect("#access_token=access123&refresh_token=refresh123&type=invite&expires_in=3600&token_type=bearer"), {
    accessToken: "access123", refreshToken: "refresh123", type: "invite", expiresIn: 3600, tokenType: "bearer"
  });
});

test("Supabase recovery callback is recognized without accepting unknown callback types", () => {
  assert.equal(parseSupabaseAuthRedirect("#access_token=a&refresh_token=b&type=recovery").type, "recovery");
  assert.equal(parseSupabaseAuthRedirect("#access_token=a&refresh_token=b&type=signup").type, "signup");
  assert.equal(parseSupabaseAuthRedirect("#access_token=a&refresh_token=b&type=unknown"), null);
  assert.equal(parseSupabaseAuthRedirect(""), null);
});

test("Supabase auth callback errors are surfaced safely", () => {
  assert.equal(parseSupabaseAuthRedirect("#error=access_denied&error_description=Invite+expired").error, "Invite expired");
});
