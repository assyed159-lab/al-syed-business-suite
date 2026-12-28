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

test("invitation tokens are consumed once and password changes use the authenticated user endpoint", () => {
  assert.match(auth, /authRedirectInFlight/);\n  assert.match(auth, /parsed\.type === "invite" \|\| parsed\.type === "recovery"/);\n  assert.match(auth, /return \{ type: parsed\.type, auth \}/);\n  assert.match(auth, /const session = await completeSession\(auth\)/);\n  assert.match(auth, /clearSupabaseAuthRedirectHash\(\)/);
  assert.match(auth, /history\.replaceState/);
  assert.match(auth, /const session = await completeSession\([\s\S]*?\);\s*window\.history\.replaceState/);
  assert.match(auth, /request\("\/auth\/v1\/user", \{\s*method: "PUT"/);
  assert.match(auth, /cleanPassword\.length < 8/);
});
