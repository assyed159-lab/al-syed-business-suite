import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612270003_subscription_payment_requests.sql", import.meta.url), "utf8");
const client = await readFile(new URL("../src/supabase.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const screen = await readFile(new URL("../src/SubscriptionPayments.jsx", import.meta.url), "utf8");

test("subscription payment records are business-scoped and clients cannot approve payments", () => {
  assert.match(migration, /business_id uuid not null references public\.businesses\(id\)/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /public\.is_business_admin\(business_id\)/);
  assert.doesNotMatch(migration, /public\.is_business_member\(business_id\)/);
  assert.match(migration, /revoke all on public\.business_subscription_payments from anon, authenticated/);
  assert.match(migration, /grant select on public\.business_subscription_payments to authenticated/);
  assert.match(migration, /status text not null default 'pending'/);
  assert.doesNotMatch(migration, /create policy[\s\S]*for update/i);
  assert.doesNotMatch(migration, /create policy[\s\S]*for insert/i);
});

test("only business admins can submit payment requests through a validated RPC", () => {
  assert.match(migration, /p_business_id uuid/);
  assert.match(migration, /public\.is_business_admin\(p_business_id\)/);
  assert.match(client, /p_business_id: session\.business_id/);
  assert.match(migration, /p_payment_method not in \('jazzcash','easypaisa','bank'\)/);
  assert.match(migration, /amount numeric\(14,2\) not null/);
  assert.match(migration, /p_amount is null or p_amount <= 0/);
  assert.match(client, /maximum 2 decimal places allowed hain/);
  assert.match(migration, /unique \(business_id, payment_method, payment_reference\)/);
  assert.match(migration, /business_subscription_payments_method_reference_global_uidx/);
  assert.match(migration, /lower\(trim\(payment_reference\)\)/);
  assert.match(migration, /already been submitted on the platform/);
  assert.match(migration, /revoke all on function public\.submit_business_subscription_payment[\s\S]*from public, anon/);
  assert.match(migration, /grant execute on function public\.submit_business_subscription_payment\(uuid,text,numeric,text,text,text\)\s+to authenticated/);
});

test("subscription payment page submits a request and displays history without client-side approval", () => {
  assert.match(client, /submit_business_subscription_payment/);
  assert.match(client, /getBusinessSubscriptionPayments/);
  assert.match(app, /SubscriptionPayments/);
  assert.match(app, /Subscription & Payments/);
  assert.match(screen, /JazzCash/);
  assert.match(screen, /Easypaisa/);
  assert.match(screen, /Bank Transfer/);
  assert.doesNotMatch(screen, /Cash \(in person\)/);
  assert.doesNotMatch(screen, /Official cash receipt number/);
  assert.match(screen, /Payment verify hone tak plan active nahi hoga/);
  assert.match(screen, /Payment Request History/);
  assert.match(screen, /Payment verify hone tak plan active nahi hoga/);
  assert.doesNotMatch(screen, /approveBusinessSubscriptionPayment/);
});
