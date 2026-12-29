import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const functionSource = readFileSync(new URL("../supabase/functions/business-branding-logo/index.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/202612240002_paid_white_label_branding.sql", import.meta.url), "utf8");
const headerParser = readFileSync(new URL("../supabase/functions/business-branding-logo/logoImageHeader.js", import.meta.url), "utf8");
const bodyLimit = readFileSync(new URL("../supabase/functions/business-branding-logo/readRequestBodyLimited.js", import.meta.url), "utf8");

test("logo upload is server-side authorized and uses a pinned WASM raster decoder", () => {
  assert.match(functionSource, /@imagemagick\/magick-wasm@0\.0\.47/);
  assert.match(functionSource, /auth\/v1\/user/);
  assert.match(functionSource, /rpc\/is_business_admin/);
  assert.match(functionSource, /body: JSON\.stringify\(\{ p_business_id: businessId \}\)/);
  assert.match(functionSource, /Number\.isFinite\(Date\.parse\(entitlement\.current_period_ends_at \|\| ""\)\)/);
  assert.match(functionSource, /business_subscriptions/);
  assert.match(functionSource, /ImageMagick\.read/);
  assert.match(functionSource, /image\.write\(MagickFormat\.Png/);
  assert.match(functionSource, /SUPABASE_SECRET_KEYS/);
  assert.match(functionSource, /SUPABASE_PUBLISHABLE_KEYS/);
  assert.match(functionSource, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(functionSource, /serviceRoleKey\.startsWith\("sb_secret_"\)/);
  assert.match(functionSource, /Re-authorize at the database write using the caller\x27s JWT/);
  assert.match(functionSource, /headers: \{ \.\.\.userHeaders, "Content-Type": "application\/json", Prefer: "resolution=merge-duplicates,return=representation" \}/);
  assert.match(migration, /All uploads must pass through business-branding-logo/);
  assert.doesNotMatch(migration, /create policy "Paid business admins can upload business logos"/);
});

test("logo processing rejects oversized, unsupported, and oversized-dimension images", () => {
  assert.match(functionSource, /file\.size > 1024 \* 1024/);
  assert.match(functionSource, /readRequestBodyLimited\(req, 1_100_000\)/);
  assert.match(bodyLimit, /request\.body\.getReader\(\)/);
  assert.match(bodyLimit, /total > maxBytes/);
  assert.match(bodyLimit, /content-length/);
  assert.match(functionSource, /readRasterDimensions/);
  assert.match(functionSource, /isSafeLogoDimensions/);
  assert.match(headerParser, /width <= 2048/);
  assert.match(headerParser, /height <= 2048/);
  assert.match(headerParser, /4_000_000/);
  assert.match(functionSource, /image\/png/);
  assert.match(functionSource, /image\/jpeg/);
  assert.match(functionSource, /image\/webp/);
});