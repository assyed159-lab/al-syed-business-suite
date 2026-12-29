import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../supabase/migrations/202612240002_paid_white_label_branding.sql", import.meta.url), "utf8");
const integrationMigration = readFileSync(new URL("../supabase/migrations/202612280001_unify_paid_branding_subscription_entitlements.sql", import.meta.url), "utf8");
const subscriptionMigration = readFileSync(new URL("../supabase/migrations/202612270006_additional_paid_shop_licensing.sql", import.meta.url), "utf8");
const paymentReviewMigration = readFileSync(new URL("../supabase/migrations/202612270004_secure_subscription_review.sql", import.meta.url), "utf8");

test("white-label migration has complete UUID-scoped Storage policies and no malformed SQL fragments", () => {
  assert.match(migration, /\^\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{12\}\$/i);
  assert.match(migration, /storage\.foldername\(name\)\)\[2\] = 'logo'/);
  assert.match(migration, /array_length\(storage\.foldername\(name\), 1\) = 2/);
  assert.doesNotMatch(migration, /\^\[0-9a-f-\]\{36\}/);
  assert.equal((migration.match(/comment on table public\.business_subscription_entitlements is/gi) || []).length, 1);
});

test("white-label entitlement is stored on the authoritative paid subscription only", () => {
  assert.match(subscriptionMigration, /add column if not exists white_label_enabled boolean not null default false/i);
  assert.match(paymentReviewMigration, /white_label_enabled = true/i);
  assert.match(integrationMigration, /business_subscriptions/);
  assert.match(integrationMigration, /drop table if exists public\.business_subscription_entitlements/i);
  assert.doesNotMatch(integrationMigration, /business_subscription_entitlements\s+where/i);
});

test("expired business admins may clear an old logo but cannot set a new logo", () => {
  assert.match(migration, /logo_path is not null\s+or exists\s*\(/);
  assert.match(migration, /logo_path is null\s+or exists\s*\(/);
  assert.match(migration, /create policy "Business admins can read their business logos for cleanup"/);
  assert.match(migration, /public\.is_business_admin\(\(\(storage\.foldername\(name\)\)\[1\]\)::uuid\)/);
  assert.match(migration, /create policy "Business admins can clean up their business logos"/);
  assert.doesNotMatch(migration, /create policy "Paid business admins can delete business branding"/);
});


test("logo uploads cannot bypass the trusted image sanitizer through Storage REST", () => {
  assert.doesNotMatch(migration, /create policy "Paid business admins can upload business logos"/);
  assert.match(migration, /All uploads must pass through business-branding-logo/);
});

test("Settings refreshes paid branding on business switch and ignores stale requests", () => {
  const settingsUi = readFileSync(new URL("../src/Settings.jsx", import.meta.url), "utf8");
  assert.match(settingsUi, /window\.addEventListener\("businessContextChanged", loadBranding\)/);
  assert.match(settingsUi, /window\.removeEventListener\("businessContextChanged", loadBranding\)/);
  assert.match(settingsUi, /let requestVersion = 0/);
  assert.match(settingsUi, /version !== requestVersion/);
  assert.match(settingsUi, /setBranding\(null\)/);
});

test("App header branding clears on business switch and ignores stale tenant responses", () => {
  const appUi = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(appUi, /let requestVersion = 0/);
  assert.match(appUi, /setBusinessBranding\(null\)/);
  assert.match(appUi, /version === requestVersion/);
  assert.match(appUi, /window\.addEventListener\("businessContextChanged", loadBranding\)/);
  assert.match(appUi, /window\.removeEventListener\("businessContextChanged", loadBranding\)/);
});


test("Invoices clears tenant logo on business switch and ignores stale branding responses", () => {
  const invoicesUi = readFileSync(new URL("../src/Invoices.jsx", import.meta.url), "utf8");
  assert.match(invoicesUi, /let brandingRequestVersion = 0/);
  assert.match(invoicesUi, /version === brandingRequestVersion/);
  assert.match(invoicesUi, /brandingRequestVersion \+= 1/);
  assert.match(invoicesUi, /window\.addEventListener\("businessContextChanged", loadBusinessBranding\)/);
  assert.match(invoicesUi, /window\.removeEventListener\("businessContextChanged", loadBusinessBranding\)/);
  assert.match(invoicesUi, /setBranding\(null\)/);
});


test("Settings ignores stale logo upload and removal results after a business switch", () => {
  const settingsUi = readFileSync(new URL("../src/Settings.jsx", import.meta.url), "utf8");
  assert.equal((settingsUi.match(/const requestedBusinessId = getCloudSessionContext\(\)\.businessId/g) || []).length, 2);
  assert.equal((settingsUi.match(/if \(getCloudSessionContext\(\)\.businessId !== requestedBusinessId\) return;/g) || []).length, 4);
});
test("manual paid shop entitlement follows license lifecycle",()=>{assert.match(integrationMigration,/sync_manual_shop_white_label_entitlement/);});
