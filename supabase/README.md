

## Subscription, device licensing and payment review rollout

The subscription feature is a separate, staged migration chain. PR #201 is stacked on the owner-registration/trial work in PR #200; merge/review the parent first, then apply and validate this complete chain in a disposable Supabase staging project:

1. `202612270001_owner_self_registration_trial.sql` — from PR #200; verified-email owner provisioning and a single 14-day trial.
2. `202612270002_business_device_licensing.sql` — installation-scoped device activations and server-enforced device limits.
3. `202612270003_subscription_payment_requests.sql` — owner/admin PKR requests for JazzCash, Easypaisa, and bank transfer.
4. `202612270004_secure_subscription_review.sql` — service-role-only payment approval, paid period dates, and expired paid-device activation guard.
5. `202612270005_enforce_active_business_entitlements.sql` — database write guards after trial/paid expiry.
6. `202612270006_additional_paid_shop_licensing.sql` — group-owner creation of separately licensed additional shops; new shops start pending with no second free trial and become operational only after payment approval.

**Do not apply this chain to production until the full chain passes in a disposable staging project and the owner explicitly authorizes rollout.** The PostgreSQL CI fixture is synthetic and is not a substitute for testing the actual Supabase Auth schema, RLS, PostgREST, Storage, and Edge Runtime.

### Subscription review Edge Function

Deploy `review-subscription-payment` only after the migrations are applied and a trusted platform administrator has been formally designated. Configure server-side Edge Function secrets:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never expose this key to the browser.
- `APP_ALLOWED_ORIGINS` — comma-separated exact application origins, including the production GitHub Pages origin and any approved staging origin.

- `APP_AUTH_REDIRECT_URL` — exact application URL used after an owner accepts a manual-shop invitation. For the current GitHub Pages app use `https://assyed159-lab.github.io/al-syed-business-suite/`; add the exact URL to Supabase Auth redirect allowlist. The Edge Function rejects redirects whose origin is not in `APP_ALLOWED_ORIGINS`.

The Edge Function revalidates the operator with Supabase Auth and requires immutable `app_metadata.platform_admin = true`. The database review RPC independently requires a service-role JWT and verifies that the reviewer ID belongs to a user with that immutable app metadata. Do not set this flag in `user_metadata`, do not expose an admin toggle in the client, and do not designate an operator without explicit owner authorization.

### Payment and pricing limitations

- Payment submission is a manual reference workflow, not a JazzCash/Easypaisa/bank gateway integration.
- The app currently does not contain official plan prices, merchant IDs, wallet numbers, or bank account details. Do not instruct shops to transfer funds until Al Syed Group has supplied and published verified payment instructions and plan prices.
- A request stays pending until an authorized platform administrator independently verifies the transaction in the provider/bank record and enters the exact received amount, subscription duration, and device allowance.
- Client roles cannot approve payments or directly edit subscription/device records.
- Cash-in-person payment is intentionally not offered until an official receipt and collection workflow exists.

### Required staging checks

- Test unconfirmed owner signup creates no group/business; confirming the email creates exactly one group, business, owner/admin memberships, Main Branch, PKR settings, and 14-day trial.
- Test the owner trigger after the entitlement guard migration is installed; the initial business INSERT must work while later expired-business updates/deletes are blocked. Test additional shop creation by a group owner, no free trial, idempotent retries, unauthorized group denial, pending device/write denial, and activation only after a verified payment.
- Test same-device staff login, new-device admin-only activation, concurrent slot contention, deactivation after expiry, and device-limit enforcement.
- Test payment duplicate references, amount mismatch, rejected requests, duplicate approval, approved period extension, and renewal after expiry.
- Test Edge Function origin allowlist, expired/invalid sessions, non-platform-admin denial, pending-list isolation, service-role secret handling, and actual cold start.
- Verify operational table schemas all include the business key expected by the entitlement trigger before applying it.
- Confirm the production platform admin, official plan prices, and payment account instructions separately before any live activation.

**Current status:** These files are in a draft PR only. No production migrations, Edge Function deployments, Auth metadata, subscriptions, device activations, payment records, or business data have been changed.

### Platform-admin cash shop registration (draft feature)
Migration `202612270007_platform_manual_shop_registration.sql` adds a private registry and service-role-only provisioning/license RPCs. The trusted review Edge Function invites the customer by email, provisions a paid active shop only after the operator confirms cash receipt, and supports later suspend/reactivate with a new duration and device cap. The customer sets their own password through the Auth invitation; the app never collects or stores passwords. The operator must already have immutable `app_metadata.platform_admin=true`. Apply only in isolated Supabase staging after reviewing Auth invitation redirects and rollback behavior; never test against production.
#### Invitation acceptance in the app

The client recognizes Supabase Auth invitation/recovery callbacks (type=invite or type=recovery) from the URL fragment and validates the access token against Auth without persisting an app session yet. It asks the customer to choose and confirm a new password, sends that password directly to the authenticated Supabase Auth user endpoint, and only then establishes the authorized shop/device session. The password and pending invitation tokens are not stored in app tables or browser preferences. The callback fragment remains available if session establishment fails and is removed only after password update and session establishment succeed. Duplicate React Strict Mode effect execution shares one in-flight callback operation. CI covers invitation/recovery/signup token parsing, callback errors, password setup routing, no premature session persistence, and the authenticated password update contract.

Live staging must still verify the actual email template, invite token format, redirect allowlist, customer password setup, and first authorized login before production rollout.