import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const login = await readFile(new URL("../src/Login.jsx", import.meta.url), "utf8");
const auth = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");

test("invited owners are routed to a password setup screen", () => {
  assert.match(login, /consumeSupabaseAuthRedirect\(\)/);
  assert.match(login, /result\.type === "invite"/);
  assert.match(login, /Set Your Account Password/);
  assert.match(login, /Set Password & Open Shop/);
  assert.match(login, /setCurrentUserPassword\(password, invitationAuth\)/);
  assert.match(login, /password !== confirmPassword/);
});

test("invitation tokens are not persisted as a session before the owner sets a password", () => {
  assert.match(auth, /authRedirectInFlight/);
  const inviteBranch = auth.match(/if \(parsed\.type === "invite" \|\| parsed\.type === "recovery"\) \{([\s\S]*?)\n      \}/)?.[1] || "";
  assert.match(inviteBranch, /return \{ type: parsed\.type, auth \}/);
  assert.doesNotMatch(inviteBranch, /completeSession|saveSession/);
});

test("password setup updates the authenticated Auth user before establishing the shop session", () => {
  const passwordSetup = auth.slice(
    auth.indexOf("export async function setCurrentUserPassword"),
    auth.indexOf("export async function signUpBusinessOwner")
  );
  assert.match(passwordSetup, /request\("\/auth\/v1\/user", \{\s*method: "PUT"/);
  assert.match(passwordSetup, /const session = await completeSession\(auth\)/);
  assert.match(passwordSetup, /clearSupabaseAuthRedirectHash\(\)/);
  assert.match(passwordSetup, /cleanPassword\.length < 8/);
});
