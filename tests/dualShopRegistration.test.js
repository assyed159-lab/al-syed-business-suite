import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261221170000_dual_shop_registration_and_platform_admin.sql", import.meta.url), "utf8");
const fixture = await readFile(new URL("../supabase/tests/subscription_review_postgres_fixture.sql", import.meta.url), "utf8");
const postgresTest = await readFile(new URL("../supabase/tests/subscription_review_postgres.test.sql", import.meta.url), "utf8");
const edge = await readFile(new URL("../supabase/functions/admin-shop-management/index.ts", import.meta.url), "utf8");
const paymentReview = await readFile(new URL("../supabase/functions/review-subscription-payment/index.ts", import.meta.url), "utf8");
const paymentReviewAuditMigration = await readFile(new URL("../supabase/migrations/20261224100000_atomic_subscription_review_audit.sql", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const login = await readFile(new URL("../src/Login.jsx", import.meta.url), "utf8");
const dashboard = await readFile(new URL("../src/SuperAdminDashboard.jsx", import.meta.url), "utf8");
const emailTemplate = await readFile(new URL("../docs/supabase-auth-email-templates.md", import.meta.url), "utf8");

test("dual registration reuses the existing shop, subscription and payment tables", () => {
  assert.match(migration, /alter table public\.businesses[\s\S]*registration_source text not null default 'online'/i);
  assert.match(migration, /alter table public\.business_subscription_payments[\s\S]*payment_method in \('jazzcash','easypaisa','bank','cash','other'\)/i);
  assert.doesNotMatch(migration, /create table if not exists public\.(business_subscriptions|business_subscription_payments)\b/i);
  assert.match(migration, /registration_source in \('manual','online'\)/i);
  assert.match(migration, /registration_request_id_uidx/i);
});

test("manual shop provisioning is idempotent, privileged and auditable", () => {
  for (const expected of [
    "platform_admin_register_shop",
    "auth.jwt()->>'role','') <> 'service_role'",
    "raw_app_meta_data->>'platform_admin'",
    "manual_shop_owner",
    "manual_registration_request_id",
    "business_group_members",
    "business_members",
    "public.branches",
    "public.business_settings",
    "public.business_subscriptions",
    "public.business_subscription_payments",
    "platform_admin_audit_logs",
    "activation_email_sent_at",
    "activation_email_error",
    "payload_hash",
    "'manual'"
  ]) assert.ok(migration.includes(expected), "Missing manual registration safeguard: " + expected);
  assert.match(migration, /alter table public\.platform_admin_audit_logs enable row level security/i);
  assert.match(migration, /revoke all on public\.platform_admin_audit_logs from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.platform_admin_register_shop[\s\S]*to service_role/i);
});

test("Super Admin operations include shop listing, offline payments, renewal and status controls", () => {
  for (const expected of [
    "platform_admin_list_shops",
    "platform_admin_manage_shop_subscription",
    "'renew'",
    "'record_payment'",
    "'change_plan'",
    "'suspend'",
    "'activate'",
    "legacy_grandfathered",
    "business_subscription_payments",
    "platform_admin_audit_logs"
  ]) assert.ok(migration.includes(expected), "Missing platform management action: " + expected);
  assert.match(postgresTest, /Manual registration retry duplicated payment history/i);
  assert.match(postgresTest, /Super Admin could not suspend a shop/i);
  assert.match(postgresTest, /Super Admin could not reactivate a shop/i);
  assert.match(postgresTest, /Super Admin offline payment history is incomplete/i);
  assert.match(postgresTest, /Manual shop owner membership is not isolated by business/i);
  assert.match(postgresTest, /Legacy shop activation did not restore grandfathered state/i);
});

test("Edge Function never trusts browser-supplied roles or exposes the service role key", () => {
  assert.match(edge, /auth\.getUser\(token\)/);
  assert.match(edge, /callerData\.user\.app_metadata\?\.platform_admin !== true/);
  assert.match(edge, /Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.match(edge, /auth\.admin\.inviteUserByEmail/);
  assert.match(edge, /auth\.admin\.generateLink/);
  assert.match(edge, /api\.resend\.com\/emails/);
  assert.match(edge, /RESEND_API_KEY/);
  assert.match(edge, /manual_invitation_resent/);
  assert.match(edge, /platform_admin_register_shop/);
  assert.match(edge, /platform_admin_manage_shop_subscription/);
  assert.match(paymentReview, /review_business_subscription_payment/);
  assert.match(paymentReviewAuditMigration, /online_payment_approved/);
  assert.match(paymentReviewAuditMigration, /online_payment_rejected/);
  assert.match(paymentReviewAuditMigration, /insert into public\.platform_admin_audit_logs/);
  assert.match(paymentReviewAuditMigration, /same transaction/i);
  assert.match(paymentReview, /api\.resend\.com\/emails/);
  assert.match(paymentReview, /RESEND_API_KEY/);
  assert.match(paymentReview, /ALSYED_FROM_EMAIL/);
  assert.match(paymentReview, /activation_email_sent_at/);
  assert.match(client, /reviewPlatformSubscriptionPayment/);
  assert.match(client, /manual_shop_setup_completed/);
  assert.match(dashboard, /Verify & Activate/);
  assert.match(dashboard, /Retry Welcome Email/);
  assert.doesNotMatch(client, /SUPABASE_SERVICE_ROLE_KEY|service_role/i);
});

test("the existing online owner signup remains enabled and marked online by database default", () => {
  assert.match(migration, /registration_source text not null default 'online'/i);
  assert.match(client, /export async function signUpBusinessOwner/);
  assert.match(client, /onboarding_type:\s*"business_owner"/);
  assert.match(login, /signUpBusinessOwner/);
  assert.match(postgresTest, /registration_source'='online'/i);
});

test("invitation and signup redirects provide password setup and confirmation handling", () => {
  assert.match(client, /consumeAuthActionFromUrl/);
  assert.match(app, /consumeAuthActionFromUrl/);
  assert.match(app, /initialAuthAction=\{authAction\}/);
  assert.match(client, /completeAuthRedirect/);
  assert.match(client, /setPasswordFromAuthAction/);
  assert.match(login, /Set Your Password/);
  assert.match(login, /Set Password & Open Shop/);
  assert.match(edge, /manual_shop_owner/);
  assert.match(emailTemplate, /Invite User template/i);
  assert.match(emailTemplate, /Reset Password template/i);
  assert.match(emailTemplate, /\{\{ \.ConfirmationURL \}\}/);
});

test("Super Admin navigation and manual registration UI are gated by trusted app metadata", () => {
  assert.match(client, /const isPlatformAdmin = auth\.user\.app_metadata\?\.platform_admin === true/);
  assert.match(client, /is_platform_admin: isPlatformAdmin/);
  assert.equal((client.match(/is_platform_admin: isPlatformAdmin/g) || []).length, 2);
  assert.match(app, /name === "Super Admin"\) return isPlatformAdmin/);
  assert.match(app, /page === "Super Admin" && isPlatformAdmin/);
  assert.match(dashboard, /Manual Shop Registration/);
  assert.match(dashboard, /Record Payment Only/);
  assert.match(dashboard, /Resend Owner Invitation/);
  for (const label of [
    "Shop Name", "Shop Owner Name", "Email Address", "Mobile Number",
    "Shop Address", "Subscription Plan", "Subscription Duration (days)",
    "Payment Method", "Amount Received (PKR)", "Payment Reference", "Registration Notes"
  ]) assert.ok(dashboard.includes(label), "Missing registration field: " + label);
});

test("Super Admin manual registration and renewals accept JazzCash and Easypaisa", () => {
  assert.equal(migration.split("p_payment_method not in ('cash','jazzcash','easypaisa','bank','other')").length - 1, 2);
  assert.ok(edge.includes('if (!["cash", "jazzcash", "easypaisa", "bank", "other"].includes(paymentMethod))'));
  assert.equal((dashboard.match(/option value="jazzcash"/g) || []).length, 2);
  assert.equal((dashboard.match(/option value="easypaisa"/g) || []).length, 2);
  assert.ok(postgresTest.includes("payment_method='jazzcash'"));
  assert.ok(postgresTest.includes("'easypaisa','EP-MAN-0001'"));
});

test("Super Admin retries keep idempotency keys tied to the exact submitted payload", () => {
  assert.ok(dashboard.includes('const registrationKey = "al-syed-suite:manual-registration:" + requestFingerprint(form);'));
  assert.ok(dashboard.includes('const key = selectedShop.business_id + ":" + operation + ":" + requestFingerprint(extra);'));
});

test("platform-only Super Admin accounts can sign in without a tenant device license", async () => {
  const source = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const isPlatformAdmin = auth\.user\.app_metadata\?\.platform_admin === true/);
  assert.match(source, /A trusted platform administrator may be a platform-only account with no[\s\S]*?tenant membership/);
  assert.match(source, /isPlatformAdmin && !profile\.business_id[\s\S]*?device_activation_status: "platform_admin"/);
  assert.match(source, /\(!saved\?\.business_id && saved\?\.is_platform_admin !== true\)/);
  assert.match(source, /if \(isPlatformAdmin && !profile\.business_id\) \{[\s\S]*?saveSession\(platformSession\)/);
  assert.match(app, /user\.is_platform_admin && !user\.business_id[\s\S]*?setPage\("Super Admin"\)/);
  assert.match(app, /user\.is_platform_admin && !user\.business_id[\s\S]*?setBranches\(\[\]\)/);
});
