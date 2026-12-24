# Latest development checkpoint — 2026-12-24

> This section supersedes older integration snapshot details below. Confirm current GitHub refs before continuing.

- **Active branch:** `integration/subscription-licensing-review`
- **Latest verified feature commit:** `0fba3848f9410b286c66c91d9e7e4f28259bfbfa`
- **Completed security improvement:** online subscription payment decisions and immutable platform audit evidence are now written in the same PostgreSQL transaction. If the audit insert fails, payment status and subscription entitlement changes roll back together.
- **Edge Function:** removed the separate post-transaction audit write; it now relies on the transactionally recorded audit evidence. Email delivery remains a separate post-approval operation and cannot roll back a verified payment.
- **New migration:** `supabase/migrations/20261224100000_atomic_subscription_review_audit.sql`, applied only in disposable CI PostgreSQL. The subscription CI workflow applies it after the dual-shop/platform-admin migration.
- **New tests:** successful approvals and rejections must create actor/payment/decision audit evidence; a synthetic audit insert failure must leave payment pending, subscription unchanged, and no audit row.
- **Verification on exact feature commit `0fba384`:**
  - Application build and 296 automated tests: [51546427393](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51546427393) — passed.
  - Subscription onboarding/review PostgreSQL: [51546427396](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51546427396) — passed, including rollback-on-audit-failure test.
  - POS/Purchase, Cash Register, Sales Returns/Exchanges PostgreSQL: [51546427401](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51546427401) — all three jobs passed.
- **PR #13 remains draft and unmerged.** Its base snapshot is stale at `e69d10b` while current `main` is `5529bcc`; the integration branch is 97 commits behind and 608 commits ahead of that old base, with 133 changed files. Do not blind-merge/rebase/force-push.
- **Production safety:** no production migration, Edge Function deployment, account metadata change, subscription activation, or payment collection occurred. The new migration and Edge Function changes are not live.
- **Next:** continue clean-integration planning and security review. Keep owner-only bootstrap and all production activation steps gated by explicit authorization.

---

# Current handover — 2026-12-24 (latest verified integration snapshot)

> This block supersedes older snapshot values further below. Verify live refs and checks before continuing.

- **Active branch:** `integration/subscription-licensing-review`
- **Latest feature commit:** `722af90b4213460e450038def6dd5aaea021ab00`
- **Latest status/documentation commit:** `c995711028bf250c4bce170e4c7dce319a7f3bb7` (documentation-only; Build, Subscription PostgreSQL and POS/Purchase PostgreSQL workflows all passed).
- **PR #13:** open, draft, unmerged and not deployed. It remains conflicted (`mergeable_state=dirty`), with 131 changed files and 601 commits at the last PR inspection. Do not blind-merge, rebase, force-push, or deploy this branch.
- **Completed improvement:** Super Admin payment approval uses an accessible in-app dialog for independently verified amount entry. Cancel/invalid amount leaves payment pending; already-approved email retries do not repeat amount verification.
- **New secure-bootstrap tooling:** `scripts/grant-platform-admin.mjs` is a guarded, one-time local script. It requires explicit `--confirm-platform-admin-bootstrap`, an exact Auth UUID and matching confirmed email, preserves existing `app_metadata`, modifies only immutable `app_metadata.platform_admin`, and reads the user back to verify. It does not trust or change `user_metadata`. Tests are in `tests/grantPlatformAdmin.test.js`; owner-only setup instructions and secret cleanup are in `docs/dual-shop-registration-activation-checklist.md`.
- **Verification on feature commit `722af90`:** Build, Subscription PostgreSQL, POS/Purchase PostgreSQL, Sales Returns/Exchanges PostgreSQL and Cash Register PostgreSQL all passed:
  - Build: [51544744900](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51544744900)
  - Subscription PostgreSQL: [51544744845](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51544744845)
  - POS/Purchase PostgreSQL: [51544744846](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51544744846)
- **Production safety:** The bootstrap script has not been run. No production Auth metadata changed, no Supabase migration applied, no Edge Function deployed, no subscription activated, and no customer cash/payment accepted by this work.
- **Next:** continue security review and prepare a dependency-aware clean integration path from current `main`. Do not merge PR #13 until conflicts and owner-only setup are resolved and reviewed.

---

# Current handover — 2026-12-24 (authoritative latest snapshot)

> This block supersedes older snapshot values further below. Keep the historical notes for context, but always verify live refs and checks before continuing.

- **Active branch:** `integration/subscription-licensing-review`
- **Latest branch commit:** `082c277850f2210c36b4db806ab26d5c8ff0cfe4`
- **Active integration PR:** [#13](https://github.com/assyed159-lab/al-syed-business-suite/pull/13), open / draft / unmerged / not deployed.
- **PR #13 merge state:** dirty (merge conflicts); 599 commits and 131 changed files at this snapshot. Do not attempt a blind merge, rebase, force-push or production deployment.
- **Latest completed UI improvement:** Super Admin online-payment approval now uses an in-app verification dialog instead of the browser `window.prompt`. The dialog explains independent verification, shows the payment method/reference, validates a positive PKR amount and leaves the request pending when cancelled or invalid. Retrying a welcome email for an already-approved payment no longer asks for a second verification amount; the server treats it as an approved replay and only retries email delivery.
- **Files changed in this step:** `src/SuperAdminDashboard.jsx`.
- **Verification on exact latest commit:** all 5 checks completed successfully:
  - `build` — run [51544026864](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51544026864)
  - `subscription-postgres` — run [51544026873](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51544026873)
  - `transaction-postgres`, `cash-register-postgres`, `sales-returns-exchanges-postgres` — run [51544027010](https://github.com/assyed159-lab/al-syed-business-suite/actions/runs/51544027010)
- **Security gate still open:** Super Admin access is checked against immutable Auth `app_metadata.platform_admin`. There is deliberately no public self-service endpoint to grant this flag. The platform owner must designate the correct account through a trusted Supabase admin process before enabling the production Edge Functions. See `docs/dual-shop-registration-activation-checklist.md`.
- **Production status:** no Supabase production migration applied, no Edge Function deployed, no Auth app metadata changed, no subscription activated and no customer cash/payment accepted by this integration work.
- **Next work:** continue a focused security review and design a clean, dependency-aware integration path from current `main`; do not merge PR #13 while it remains dirty. Recheck all live refs and workflows before every subsequent change.

---

# Al Syed Business Suite — Project Status & Continuity

> **Purpose:** This file is the durable handover record for future ChatGPT sessions and human contributors. Read this entire file and inspect the latest GitHub code before making any change. Continue from the recorded working point; do not restart the project or repeat completed work.

**Last updated:** 2026-12-22 (release readiness, main build hotfix, WhatsApp activation and shop pilot checklists)  
**Repository:** https://github.com/assyed159-lab/al-syed-business-suite  
**Default branch:** `main`  
**Active development branch:** `integration/subscription-licensing-review`  
**Active integration PR:** [#13 — Integration validation: complete Al Syed cloud business suite](https://github.com/assyed159-lab/al-syed-business-suite/pull/13)  
**PR #13 state:** Open, draft, unmerged; latest branch head `97907502dd48c06542309e6d1436ed33fcf604d7`.  
**Production branch hotfix PR:** [#14 — Restore main build by removing orphan cloud backup test](https://github.com/assyed159-lab/al-syed-business-suite/pull/14)  
**PR #14 state:** Open, not merged; exact hotfix commit `e2b00cceb518a5ab048d2ddd413025b6082deb7c` has a successful Build workflow (tests, app build, output verification and artifact upload all passed).  
**Latest integration code/test commit:** `32a12fad58ae8151869d9d55a12f6c18ff9c171e` (daily WhatsApp report backend and owner settings; all 8 required PR workflows passed on this exact code/test commit).  
**Latest integration branch head:** `97907502dd48c06542309e6d1436ed33fcf604d7` (documentation/status additions after the verified code/test commit).  
**Production main commit inspected:** `e69d10b023a3feb08c72f546a57c14131b5154a0`; its Build workflow failed because `src/cloudBackup.test.js` imports an integration-only export. PR #14 removes that orphan test from main; it has not yet been merged.  
**Production Supabase:** project `aislofgcolnmkredddab` is active/healthy; migration history ends at `20261221065327` (migration 044). Newer integration migrations remain unapplied.  
**Continuity documentation:** `PROJECT_STATUS.md`, `docs/daily-whatsapp-report-activation-checklist.md` and `docs/shop-pilot-acceptance-checklist.md` are committed on the active integration branch.


---

## 1. Mandatory continuity instructions

At the beginning of every new ChatGPT session:

1. Read this entire `PROJECT_STATUS.md` from the GitHub repository.
2. Read the current branch ref and latest commit; do not assume the SHA above is still the newest.
3. Inspect the open PR #13, its changed files, latest commit, and GitHub Actions runs for that exact commit.
4. Check the repository tree and read the relevant current source/tests/migrations before editing. The status file is a handover, not a substitute for inspecting code.
5. Identify the exact last completed step and the next unfinished task in this file. Continue there; do not repeat completed audits, tests, or code changes unless new evidence requires it.
6. Work on the active feature branch unless the project owner explicitly changes direction. Do not silently switch to `main`.
7. Preserve existing code and data. Make the smallest safe change; do not rewrite, delete, rename, reset, or revert unrelated files.
8. Never commit secrets, API keys, passwords, access tokens, service-role keys, or customer data.
9. Never merge PRs, deploy production, apply live Supabase migrations, alter production settings, or modify production business data without the owner's explicit approval.
10. After each meaningful coding session: run the relevant tests/checks, commit and push changes to GitHub, update this file with the new SHA/results/remaining work, then verify that both the code and this status file are present on GitHub.
11. If a check is still queued/running, mark it **pending**. Never call it passed until GitHub reports success. Record failures and fixes honestly.
12. At the end of every session, give the owner a short Roman Urdu handover: what changed, file(s), branch/commit, verification, what is next, and whether the owner needs to do anything.

**Important:** A new chat must fetch the latest version of this file from GitHub and fetch the latest code from the recorded active branch. Do not rely only on old ChatGPT conversation memory.

---

## 2. Product identity and goals

- Parent/company brand: **Al Syed Group**.
- Software product: **Al Syed Business Suite**. These names are locked.
- Currency: **PKR**.
- Product direction: multi-business / multi-shop business management suite with connected Web + Android/PWA experience and POS.
- Visual direction: modern, professional, futuristic app/dashboard experience.
- Business strategy: complete the usable product using free tools first; target first 5–10 shops, then reinvest early revenue. Do not introduce paid hosting/server costs before necessary and before the owner agrees.
- User workflow: owner is not a programmer. Explain only actions that genuinely require the owner's input. Give simple, exact instructions; prefer complete file replacements over patch instructions when owner-side editing is unavoidable.

### Business/product requirements to preserve

- POS and inventory linked to one central business database with branch-aware real-time cloud synchronization.
- Sales, purchases, products, categories/subcategories, stock adjustments, returns/exchanges, suppliers, customers, expenses, cash register, invoices, reports and backups.
- Barcode scanning, discounts/tax, cash and supported digital payment recording, change calculation, invoice printing and WhatsApp invoice sharing.
- Multiple businesses/shops and branches, branch switching, consolidated reports, stock transfers and auditable cash-in/cash-out approval.
- Staff roles and server-enforced permissions; owner/admin control; audit history.
- Customer membership/loyalty, store credit, vouchers/coupons and redemption.
- Online registration, 14-day trial, subscription/payment review, device/shop licensing and owner recovery access.
- WhatsApp owner reports, manual WhatsApp campaigns and stock alerts; social content support for Facebook/Instagram, with other channels subject to platform capability.
- AI-assisted reports, business questions and promotion suggestions as future product work.
- Future SaaS onboarding and paid subscriptions must have secure server-side authorization; frontend-only gating is not sufficient.

---

## 3. Repository and deployment context

- GitHub repository: https://github.com/assyed159-lab/al-syed-business-suite
- Default branch: `main`
- Active integration branch: `integration/subscription-licensing-review`
- Active PR: [#13](https://github.com/assyed159-lab/al-syed-business-suite/pull/13)
- Previously reported GitHub Pages URL: https://assyed159-lab.github.io/al-syed-business-suite/
- Vite base path has been configured as `/al-syed-business-suite/`; PWA branding uses Al Syed Business Suite.
- Build and Deploy workflows were previously reported green on the deployed main line. The active PR is still draft and has **not** been merged or deployed.
- Do not infer that the latest integration branch is live merely because its CI passes.

### Stack (verify current package/config before changing)

- React + Vite frontend.
- Supabase Auth, PostgreSQL, RLS and Edge Functions for cloud/business services.
- GitHub Actions for build, migration validation and PostgreSQL integration checks.
- PWA setup for installable web experience.

---

## 4. Current working point — exact snapshot

**Branch:** `integration/subscription-licensing-review`  
**Latest branch commit before this status update:** `750e9a9fd2e92c413fadbb0badc3fcf7ec1baca1`  
**Latest application implementation commit:** `cedcfa2ddb472690f9eaa2dd75e5b6815b7abd15`  
**PR #13:** open / draft / unmerged.

### Latest completed application work

Added a read-only Legacy Recovery Archive preview to Backup & Restore. Admin can select a previously downloaded archive, validate its metadata and protected keys, and see each section's JSON validity and top-level record count. Invalid JSON sections are reported individually for manual review. The preview does not assign ownership, import data, write to Supabase, or modify browser records.

Files changed in the latest implementation:
- `src/backupUtils.js`
- `src/backupUtils.test.js`
- `src/Backup.jsx`

Commits for the latest preview feature:
- `09ac5e57584bde6de5a1ca2be400e05b013a73d1` — archive validator and preview helper.
- `b0621cb07cd4cd0684af3de6af105b7b814678e1` — validation tests.
- `80cc00fc43537a4ffb79ce7862b4bd5011b73e09` — Backup & Restore review UI.

The prior device-local data exclusion remains completed and unchanged.

Files changed:
- `src/backupUtils.js`
- `src/backupUtils.test.js`

Behavior:
- Business backup export excludes selected-branch preference, invoice/printer settings and per-business device IDs.
- Legacy recovery archive excludes these device-local values too.
- Restore preserves the current device's selected branch, invoice settings and device ID.
- Backup validation rejects attempts to import device identity/preferences as business data.
- Regression tests cover export filtering, restore preservation and invalid imported keys.

Commit history for this specific step:
- `9844e3aa7c0053bb2def22feb4edcffbee614188` — backup utility hardening.
- `cf722c318aee22f2d0551055d0825f727ace0f69` — backup regression tests.
- `bf9dcd44c47a859ccf09037340f14b08da855155` — imported-backup device identity rejection test; current head.

### CI verification for latest branch head

GitHub Actions for latest branch head `4a4bf691db0e57abef8530307fb9208e55f67c05` were checked on 2026-12-21 and all 8 required workflows reported **completed / success**:

1. Al Syed Business Suite Build
2. Supabase Migration Syntax Check
3. Cloud Stock Transfer Check
4. Business Settings PostgreSQL RLS Check
5. Subscription Onboarding and Review PostgreSQL Check
6. Supabase Edge Function Type Check
7. POS and Purchase PostgreSQL Integration Check
8. Cloud Backup Export Check (includes cloud backup and supplier-payment backup jobs)

The Cloud Backup Export workflow's cloud-backup-export and supplier-payment-backup jobs both passed. The Build workflow runs `npm test` and `npm run build`; both completed successfully as part of the successful build job. Re-check the live GitHub status before relying on this snapshot.

### Earlier immediately preceding completed work

- Added Legacy Data Recovery Archive section to `src/Backup.jsx`. It exports unassigned legacy local records into a separate owner-review archive; it does not assign a business/branch, import records, or delete the originals.
- Commit: `e9f2dc209de16059f6bc0ead536e82c0c54ddc49`.
- All 8 CI workflows for that commit passed.
- The archive uses separate format and is rejected by normal local restore.
- Existing backup/restore safety tests already covered protected account/session data and rollback on write failure.

---

## 5. Completed project work and existing capabilities

This section records work already present in the active integration branch. It is not a claim that every item has been accepted for production. Verify current source/tests and PR #13 before making changes.

### Core app and business modules
The repository currently includes modules/components for:
- App shell and login
- Sales/POS
- Inventory and product categories
- Purchases
- Customers and customer credits
- Suppliers and supplier payments
- Expenses
- Returns/exchanges
- Invoices
- Cash Register
- Reports
- Branch Management and Stock Transfers
- User/Staff Management and permissions
- Vouchers
- Device Licensing
- Subscription Payments
- Settings and Backup/Restore

Supporting utilities include loyalty, membership, voucher validation, customer credit/payment, supplier payment allocation, stock movement, cash movement/ledger, reporting, subscription access, branch-aware storage and cloud transaction helpers.

### Cloud, security and integration work in PR #13
The integration PR includes:
- Owner self-registration and 14-day trial onboarding.
- Business device licensing and activation/deactivation.
- Subscription payment requests and restricted review flow.
- Server-side active-business entitlement enforcement with owner recovery access.
- Staff module permissions and branch-scoped access.
- Cash register permissions including `view`, `request_cash_in`, `request_cash_out`, `opening_balance`, and `close_day`.
- Cloud business settings and business-ID-scoped settings cache.
- Cloud dashboard/report metrics and return/exchange accounting.
- Atomic cloud stock transfers.
- POS, purchase, customer and supplier-payment transaction RPC validation.
- Cloud backup export and restricted supplier-payment backup RPC.
- Hardened stock movement audit suppression behavior.
- GitHub Actions workflows for build, migration syntax, Edge Function types and PostgreSQL fixtures.

### Storage and backup safety already completed
- Branch-scoped local storage no longer silently adopts unscoped legacy data into whichever branch is first opened.
- Branch storage fails closed when branch identity is missing; legacy unscoped data remains untouched.
- Business settings cache is scoped by business ID; missing/corrupt cache falls back safely; no automatic migration/deletion of old shared cache.
- Local backup excludes account/session secrets and recovery journal.
- Restore preserves protected account/session data and rolls back business-data writes if a storage write fails.
- Cloud backup and local browser backup are distinct formats; cloud export is rejected by local browser restore.
- Legacy recovery archive is separate, unassigned, owner-review-only and not accepted by normal restore.
- Device-local selected branch, invoice preferences and per-business device IDs are excluded from backup/recovery export and preserved on restore.

### Specific fixes that must not be repeated without new evidence
- Customer cloud credit refresh no longer overwrites cloud customer credits with old local legacy credit data. Commit `45235b29ca2d60ed1897fedbe6499a8f8b0dbd34`.
- Business settings cache is isolated per business ID. Commit `4253db016ff029d6b447a4f5573d3467f079f8da`.
- Local backup/restore protection and rollback tests. Commit `e77753cac6c1c8c0ffb5150a29d945f445394ccf` (later import cleanup `92bdd54af9b5532a61219bf14c83587acf22e019`).
- Legacy unscoped local data no longer auto-adopts a branch; missing branch identity fails closed. Commits `adc7b313ab5fcb4129f7267d91df9a9104df53d4`, `a40094c27c42028bcfeba65b1675634cd000a754`, `085048ece5356a4fd6ff42ad3df94676ac8e4a64`, `ec9cce0b0978713b67362c2812238148c1f70cbb`.
- Cash register staff permission catalogue and PostgreSQL regression assertions. Commits `ab8b2ffe437fc98df9a943692b6057790a816619`, `aa22887d28a763a39d62ad5b52173391d2163dd8`, `8c935506da40befaa638e72ead01de8f32d965ff`.
- Legacy recovery archive UI/export. Commit `e9f2dc209de16059f6bc0ead536e82c0c54ddc49`.
- Device-local backup exclusion. Current commit `bf9dcd44c47a859ccf09037340f14b08da855155`.

---

## 6. Supabase production safety and migration status

**Production Supabase must not be modified without explicit owner approval.**

Last known read-only production audit:
- Production project was active/healthy.
- 33/33 public tables had RLS enabled.
- Production migration history was recorded through migration `044`.
- Migrations added in PR #13 are not applied to production.
- No production data was modified during the recorded work.

New/draft migrations in the active branch include:
- `202612210045_owner_self_registration.sql`
- `202612210046_business_device_licensing.sql`
- `202612210047_subscription_payment_requests.sql`
- `202612210048_secure_subscription_review.sql`
- `202612210049_enforce_active_business_entitlements.sql`
- `202612210050_supplier_payments_admin_backup_rpc.sql`
- `20261221080000_staff_module_permissions.sql`
- `20261221100000_cloud_stock_transfers.sql`
- `20261221110000_harden_stock_movement_audit_suppression.sql`

These are **not production-applied** according to the last known audit. Re-check migration history read-only before any future deployment proposal. Do not apply them automatically.

Important prerequisites/risks:
- Migrations are incremental, not a fresh-database bootstrap; existing project base tables and helper functions are required.
- Subscription payment review is not production-ready until trusted platform admin designation and independent payment verification controls are approved.
- Supabase security review previously identified leaked-password protection disabled and SECURITY DEFINER grant warnings. Do not blanket revoke grants; review each function and intended caller. No production security setting was changed.
- A legacy `adjust_inventory_stock` RPC overload existed in production at last audit; branch migration is intended to harden legacy stock-movement audit suppression. Reassess only with a careful, read-only function/grant review.

---

## 7. Pending work / next tasks

Work these in order, checking current code and evidence before implementation.
### Priority 1 — Safe legacy data recovery workflow
- Design owner-reviewed recovery/import from the legacy archive.
- Require verified business and branch identity before import.
- Show preview, record counts, data validation errors and duplicate/conflict warnings.
- Require explicit owner confirmation for the selected target business/branch.
- Keep source archive and original browser records untouched until a verified successful import.
- Add idempotency/duplicate prevention and rollback on partial failure.
- Never silently import legacy records or assign them to a default business.
- Ensure only authorized owner/admin can perform recovery.

### Legacy source/schema audit findings (2026-12-21)
- Confirmed active application entry is `src/main.jsx` importing `src/App.jsx`. Active Sales and Inventory components do not use the old unscoped `getData/saveData` browser-storage API in the inspected current files.
- Found older, orphaned local-only code still present in the repository: root `Sales.jsx`, `src/src/App.jsx`, `src/src/src/src/src/Inventory.jsx` and `src/src/src/src/storage.js`. The nested app is not the active entry point and must not be reactivated or modified as part of recovery without a separate reason.
- The old local-only Sales component reads/writes `products`, `customers` and `sales` using the `alsyed_suite_` prefix. The old Inventory component reads/writes `products`. This confirms some legacy key names and product fields (`name`, `code`, `category`, `purchase`, `sale`, `quantity`, `id`), but it does not establish the complete historical schema for every archive section.
- Current branch storage is branch-ID scoped and fails closed without a verified branch ID. Current cloud reads are authenticated and scoped by session business ID plus branch ID.
- No safe generic client-side legacy import API or verified mapping for every historical archive section has been established. Keep preview-only behavior until a server-side staging/import transaction and full field mappings are designed and tested.
### Priority 2 — Continue active local/cloud storage isolation audit
- Review remaining active components and storage calls, especially any direct `localStorage` usage for business data.
- Distinguish device-local preferences/session/licensing from branch/business records.
- Confirm all business records have validated business/branch identity before cloud writes and offline cache writes.
- Do not change unused/orphaned components blindly. `src/SalesHistory.jsx` was previously found unreferenced by active `src/App.jsx`; verify imports before deciding whether it remains unused.
- `src/Invoices.jsx` printer preferences and `src/App.jsx` selected branch are device-local preferences, not business data.

### Priority 3 — Security and production-readiness review
- Review SECURITY DEFINER functions one by one with intended roles and authorization checks; no blanket grant revocation.
- Revisit leaked-password protection as a dashboard setting only with owner approval.
- Review branch permission enforcement end-to-end (UI route + cloud RPC/RLS/Edge Function).
- Verify cash register opening/closing and cash movement approval flows.
- Review subscription/device entitlement recovery and payment verification before production use.

### Priority 4 — Integration/acceptance testing
- Continue end-to-end tests for POS, purchase, stock movement/transfer, returns/exchanges, customer credits/payments, supplier payments, reports and backup/restore.
- Add focused tests when new issues are found; avoid redundant tests.
- Verify build and all relevant GitHub Actions for the exact final commit.
- Keep PR #13 draft until integration review and owner approval are complete.

### Priority 5 — Product completion and release planning
- Test actual Web/PWA user journeys on desktop and Android.
- Verify branch/shop onboarding, staff invites and permission restrictions.
- Verify subscription trial, payment review, device binding and owner recovery.
- Verify invoice print/share, WhatsApp workflows, customer membership/loyalty, vouchers and cash register.
- Prepare safe staging/demo flow and release checklist.
- Production merge, live migrations and deployment require explicit approval.

---

## 8. Current next action / exact resume point

**Resume from the live branch head. Latest application implementation commit is `cedcfa2ddb472690f9eaa2dd75e5b6815b7abd15`; latest branch permission audit commit is `3e3e671d733929ac2489e4dfa9d18b05335ffd95` on `integration/subscription-licensing-review`.**

1. First verify the live branch head and PR/CI state.
2. Do not redo backup/device-local hardening or the read-only archive preview; these are committed and verified.
3. A verified legacy schema mapping audit is now documented at `docs/legacy-recovery-schema-audit.md` (commit `ecc12a780ec2dc8893eeab7bfa784b10266a8b9f`). It confirms legacy `products`, `customers`, and `sales` sections from the inspected old modules, with important unresolved issues around category mapping, UUID remapping, historical payments and stock snapshots.
4. Next: inspect remaining archive section producers and the complete live/base cloud schema read-only; then design the server-side owner-authorized staging/import transaction. No direct browser table writes or import until all mappings, authorization, duplicate handling, idempotency and rollback are proven.
5. Continue the active local/cloud storage isolation audit after the import design.
6. Keep all work on the integration branch and update this file after each meaningful milestone.

---

## 9. How to work with the owner

- Owner says “carry on” to authorize routine development and testing on the active development branch.
- Do not ask the owner to explain technical details they do not work with.
- Ask only when an actual owner decision, credential, production approval, business rule, or irreversible action is required.
- Do not ask for production approval for ordinary branch-local coding/tests; do not treat “carry on” as permission to merge/deploy or alter live Supabase.
- Communicate in simple Roman Urdu when reporting progress.
- At each session end report:
  - completed change and file(s),
  - branch and exact commit SHA,
  - CI/test results (success / failed / pending),
  - production impact (normally none),
  - next task and whether owner action is needed.

---

## 10. Session update log

### 2026-12-21 — Legacy recovery archive preview added
- Audited the existing unassigned archive format, local storage protections, branch-scoped storage helpers, current branch authorization lookup and active cloud data access patterns.
- Confirmed the archive stores old unscoped keys as raw JSON strings and explicitly carries `scope: unassigned-legacy-local-data` plus `requiresOwnerReview: true`.
- Confirmed local branch storage fails closed without a branch ID and does not adopt unscoped legacy data. Existing cloud loaders use the authenticated business session and branch ID; no generic safe legacy-import transaction was identified in the reviewed client API.
- Added `validateLegacyRecoveryArchive` in `src/backupUtils.js`; it verifies archive metadata, rejects protected/device/branch-scoped keys, and reports valid/invalid JSON sections and top-level counts without writing data.
- Added regression coverage in `src/backupUtils.test.js` for valid previews, malformed JSON reporting, invalid format, protected branch/device keys and owner-review marker.
- Added a read-only archive file selector and section preview in `src/Backup.jsx`. No import action was added; no local records, cloud records or production Supabase settings were changed.
- Commits: `09ac5e57584bde6de5a1ca2be400e05b013a73d1`, `b0621cb07cd4cd0684af3de6af105b7b814678e1`, `80cc00fc43537a4ffb79ce7862b4bd5011b73e09`.
- CI for final implementation commit `80cc00fc43537a4ffb79ce7862b4bd5011b73e09`: all 8 required workflows completed successfully, including `npm test`, build, migration syntax, cloud backup, transaction, stock transfer, subscription, business settings RLS and Edge Function checks.
- PR #13 remains open/draft; production merge/deployment/live migration: none.
- Next: design the owner-authorized, server-side legacy import/staging transaction after mapping actual legacy record schemas to cloud tables.

### 2026-12-21 — Continuity system created
- Inspected repository tree, default branch, active integration branch, PR #13, README, source modules, migrations and current GitHub Actions state.
- Confirmed no existing `PROJECT_STATUS.md` was present in the inspected branch tree.
- Created this continuity document on the active integration branch in commit `bacddab570a96c612a70b32c290a47ad53dae252`.
- Added a README pointer to this file in commit `3df780b062cf00a3e077cac878c76f7aa75942e3` so future contributors can find the handover easily.
- README pointer commit: `3df780b062cf00a3e077cac878c76f7aa75942e3`; latest application/code verification commit remains `bf9dcd44c47a859ccf09037340f14b08da855155`.
- PR #13 remains open/draft; no existing application source file was edited or deleted in this continuity setup.
- CI for the application/code commit `bf9dcd44c47a859ccf09037340f14b08da855155`: all 8 workflows completed successfully. Documentation-only commits do not change application code; verify current branch/PR checks at the next session.
- Production merge/deployment/live Supabase migration: none.
- Next task: owner-reviewed legacy archive recovery design, then continue storage isolation audit.


### 2026-12-21 — Legacy schema mapping audit documented
- Re-checked PR #13 and the exact latest head before this work: `4a4bf691db0e57abef8530307fb9208e55f67c05`. All 8 GitHub Actions workflows for that head completed successfully: Build, migration syntax, stock transfer, business settings RLS, subscription onboarding/review, Edge Function type check, POS/purchase PostgreSQL integration and cloud backup export.
- Inspected the old local-only root `Sales.jsx` and orphaned nested `src/src/src/src/src/Inventory.jsx`. Confirmed the legacy keys `products`, `customers`, and `sales`, with their currently evidenced fields recorded in `docs/legacy-recovery-schema-audit.md`.
- Compared those fields with current cloud loaders and transaction RPCs. Confirmed product categories require business-owned category IDs; customer/sale/product records require business + branch scope; POS lines require cloud product UUIDs; cloud payment/change semantics differ from the old sale snapshot.
- Documented transformation rules and unresolved risks in `docs/legacy-recovery-schema-audit.md`. This is documentation only; no import code, production SQL, business data, merge or deployment was changed.
- Audit document commit: `ecc12a780ec2dc8893eeab7bfa784b10266a8b9f`.
- Next: read-only review of full base table constraints and remaining archive producers; then design a server-side staging/import transaction with owner authorization, explicit target branch, source-to-cloud ID mapping, duplicate review, idempotency and rollback.


### 2026-12-21 — Live schema mapping verified read-only
- Connected to the Al Syed Business Suite Supabase project and used SELECT-only queries against information_schema, constraints, indexes and table grants for products, categories, customers, sales, sale items, payments, stock movements and cash ledger entries.
- Confirmed the important live requirements and limits: product/category/invoice uniqueness, branch/business foreign keys, nullable legacy branch columns, UUID cloud identifiers, and SELECT-only authenticated grants on core business and financial tables.
- Added the live schema findings and their recovery implications to `docs/legacy-recovery-schema-audit.md`.
- This was read-only. No SQL writes, migration, row changes, grants, RLS policies, deployment or production settings were changed.
- Audit documentation commit: `62c2fdbdc490839ee73f2edf603bbbbea3abc08b`.
- Next: review remaining archive keys/legacy producers and design the owner-only server-side staging/import transaction; do not build or apply a production import until its full mapping and transaction tests are ready.


### 2026-12-21 — Legacy archive quality analysis and backup cache isolation
- Added `src/legacyRecoveryAnalysis.js` to validate known legacy product/customer/sale structures locally, identify duplicate product codes/IDs/invoices, check sale item-to-product and customer references, and flag malformed values. Unknown archive sections are marked unmapped rather than guessed.
- Added `tests/legacyRecoveryAnalysis.test.js` covering valid relationships, duplicate product codes, unresolved sale references, unknown sections, malformed records and legitimate negative historical profit.
- Updated `src/Backup.jsx` to show quality findings and owner-review warnings beside the existing archive preview. It remains preview-only; no upload/import/ownership assignment occurs.
- During the broader storage scan, identified business-scoped settings cache keys (`alsyed_suite_business_settings_*`) as cloud-derived cache rather than transferable business data. Updated `src/backupUtils.js` to exclude them from normal local backups and legacy recovery archives, with regression coverage in `src/backupUtils.test.js`.
- Updated `docs/legacy-recovery-schema-audit.md` with the supported-section rules, cache exclusion and file/commit record.
- Implementation commits: `f2da270a12b2f2cf51e35be6371a1a05ef0e2d0b`, `ce2f9064e7adcd70b8d413016977e69e0de3be7e`, `3748da2d99691069a16ea4002908e7148ec0eba6`, `35fba658abb924e03eb3796f0c6f4f9bece987e9`, `e0a88cac849ca7716ca5b7d8872da5d9c0775417`, `4ad95f8dc2e859e631b6e1e8ed2310b02e37cb48`. Audit doc commit: `6c2966c38580265ac77b56f304a2df50ddaab6dd`.
- GitHub Actions for application head `4ad95f8dc2e859e631b6e1e8ed2310b02e37cb48`: all 8 required workflows completed successfully — Build, Migration Syntax, Cloud Stock Transfer, POS/Purchase PostgreSQL, Cloud Backup Export, Subscription Onboarding/Review, Edge Function Type Check and Business Settings RLS. Build output verification/upload also passed; storage tests passed within the Build job.
- Read-only storage audit scanned active JS modules. Direct browser storage use in active modules is limited to device-selected branch, printer preferences, authenticated session/device identity and business-scoped settings cache; business data reads/writes use branch-scoped local storage or authenticated cloud APIs/RPCs. Old root/nested Sales/Inventory modules and `src/SalesHistory.jsx` remain orphaned and were not reactivated or modified.
- No production SQL/data/settings changes, merge or deployment. PR #13 remains open/draft.
- Next: finish CI verification for the current head, then continue the server-side legacy staging/import design and remaining end-to-end acceptance/security audit.


### 2026-12-21 — CI verification completed for legacy recovery quality analysis
- Re-checked all eight required GitHub Actions for application commit `4ad95f8dc2e859e631b6e1e8ed2310b02e37cb48`; every workflow completed successfully. The Build job's storage tests, application build, build output verification and artifact upload all passed.
- The Cloud Stock Transfer job also completed its disposable PostgreSQL migration/integration tests and stock-transfer regression tests successfully.
- The legacy recovery quality analyzer and cache-exclusion changes are now CI-verified. Documentation-only updates after this application commit do not change application code; the current branch head remains on the draft integration PR.
- No production merge, deployment, live Supabase migration, setting change or business data write was performed.


### 2026-12-21 — Branch permission security review
- Reviewed frontend route gating and the canonical permission catalogue, staff management UI, staff invitation Edge Function, staff-permission SQL migration, stock transfer UI/RPC and cash register UI/RPC boundaries.
- Confirmed Stock Transfers is intentionally business-admin-only across the admin-only frontend route, business-admin RLS and `commit_stock_transfer` RPC.
- Confirmed the staff permission migration rewrites cash request RPC checks to the exact `cash_register.request_cash_in` / `cash_register.request_cash_out` action based on request type. Opening balance, daily close and cash approval/rejection remain business-admin-only and are enforced in SQL as well as UI.
- Confirmed the permission catalogue rejects unknown modules/actions and non-boolean grants; regression tests compare frontend, invitation Edge Function and SQL permission catalogues.
- Added `docs/branch-permission-security-audit.md`. No new defect requiring a code change was identified in the reviewed boundaries.
- All 8 CI workflows for application commit `4ad95f8dc2e859e631b6e1e8ed2310b02e37cb48` passed. The security audit was read-only; no production permissions, RLS policies, functions, grants, data, migration history or settings were changed.
- Audit document commit: `8eb49f7f0e9a465cfc8dbe1d246a50ee7e722357`.
- Next: continue end-to-end security review of remaining branch-scoped mutation flows and acceptance tests, then design the secure legacy staging/import transaction. Keep PR #13 draft and production untouched.


### 2026-12-21 — Frontend mutation permission guards hardened
- Added invocation-time permission checks to inventory create/edit/archive/stock-adjust handlers and admin-only category handlers; customer profile/payment/store-credit handlers; supplier create/edit/delete/payment handlers; cash register cash-in/cash-out request, admin review, opening balance and daily closing handlers; and POS voucher redemption.
- Added `tests/frontendPermissionGuards.test.js` to assert the handler-level checks remain in place.
- Updated `docs/branch-permission-security-audit.md` with the defense-in-depth changes and test record.
- Application commit: `cedcfa2ddb472690f9eaa2dd75e5b6815b7abd15`; security audit doc commit: `3e3e671d733929ac2489e4dfa9d18b05335ffd95`.
- All 8 GitHub Actions workflows for application commit `cedcfa2ddb472690f9eaa2dd75e5b6815b7abd15` completed successfully. This includes Node tests, production build, migration syntax, PostgreSQL transaction integration, stock transfers, cloud backup, subscription checks, business settings RLS and Edge Function type check.
- PR #13 remains open/draft. No production merge, deployment, live SQL/migration, permissions, settings or business data were changed.
- Next: continue review of remaining branch-scoped mutation and RLS boundaries and end-to-end acceptance; resume legacy staging/import design after this security pass.


### 2026-12-21 — Continued branch authorization and acceptance review

- Re-fetched PR #13 and the active branch snapshot. PR #13 remains open, draft, mergeable and unmerged; branch is `integration/subscription-licensing-review`; latest PR head at this review was `1844e37a42985df70279d89c1b86af0a59ccb8f1`.
- Re-verified the application implementation commit `cedcfa2ddb472690f9eaa2dd75e5b6815b7abd15`: all eight required PR workflows completed successfully — Build, Supabase Edge Function Type Check, Cloud Backup Export, Migration Syntax, POS/Purchase PostgreSQL Integration, Cloud Stock Transfer, Subscription Onboarding/Review PostgreSQL and Business Settings RLS.
- Continued read-only review of active Returns, Vouchers, Branch Management and Expenses/Purchases code paths alongside the staff-permission and subscription-entitlement migrations.
- Confirmed Returns uses separate grants for return creation, exchange creation and refund payout confirmation, and the cloud transaction RPCs are permission-scoped by the staff-permission migration. Confirmed voucher create/edit/delete handlers are guarded in the UI and the migration adds matching action-scoped RLS policies; POS voucher redemption is separately checked in the transaction RPC.
- Confirmed Branch Management is an owner/admin surface in the active app route model; cross-branch Stock Transfers remain business-admin-only. Expenses and purchases use cloud transaction RPCs with idempotency keys and branch/business context rather than local-only writes.
- No new authorization defect was confirmed in this pass. This is a code/migration review of the integration branch and disposable CI fixtures, not proof that the unapplied integration migrations are active in production.
- No application code was changed in this review. No production SQL, business data, permissions, RLS, settings, merge or deployment was changed.
- Documentation update only; PR #13 remains draft and production remains untouched.
- Next: continue remaining RLS/SECURITY DEFINER and workflow acceptance review, then finish the secure owner-authorized legacy recovery staging/import design. Keep legacy archive preview-only until mappings, idempotency, duplicate handling, authorization and rollback are fully tested.


### 2026-12-21 — Read-only production RLS and SECURITY DEFINER audit

- Ran SELECT-only catalog queries against production PostgreSQL for all public base tables, policies, SECURITY DEFINER functions, function EXECUTE grants, exposed views and selected table privileges.
- Confirmed all 33 inspected public base tables have RLS enabled. RLS is not forced. No public views/materialized views were found.
- Two tables (`business_transaction_requests`, `supplier_payments`) had no RLS policies in the inspected catalog; direct anon/authenticated table privileges were also absent, so these roles do not have direct Data API table access through grants.
- Selected finance/audit tables allow authenticated SELECT but not direct authenticated INSERT/UPDATE/DELETE, consistent with RPC-only writes.
- All inspected public SECURITY DEFINER functions use an empty search_path and none is executable by anon. Branch staff assignment is service_role-only; stock movement capture is trigger-only. Reviewed group manager, group/business linking, cash review and branch authorization definitions; expected auth.uid()/owner/admin checks were present.
- Recorded findings and follow-up in `docs/production-definer-rls-audit.md`, commit `98738086a0b7e7224079d21fbf299b871ab36e1a`.
- Important distinction: production still has the pre-integration generic permission policies. PR #13 migration `20261221080000_staff_module_permissions.sql` is not applied to production; the action-specific permissions are not yet live. No production changes were made.
- Re-checked PR #13 CI for head `e824dbf23826a2306fc3a8c3639ad9aedcc98410`: at audit time, Cloud Backup Export and Supabase Edge Function Type Check were completed/success; Build, Migration Syntax, Stock Transfer, POS/Purchase PostgreSQL, Subscription Review PostgreSQL and Business Settings RLS were still in progress. Do not call this head fully green until all eight finish.
- Next: extend negative authorization tests for cross-business/cross-branch, inactive branch/membership and missing action grants; then continue secure legacy recovery staging design. Keep PR #13 draft and production untouched.


### 2026-12-21 — Added cross-business and inactive-branch negative authorization tests

- Extended `supabase/tests/staff_permissions_postgres.test.sql` with a second business/branch fixture and negative checks proving a staff member cannot use a valid membership to access a branch ID belonging to another business or a mismatched business/branch pair.
- Added a negative check proving an otherwise active staff membership loses access immediately when its branch is inactive; fixture reactivates the branch afterward so later tests remain isolated.
- Test change commit: `1ca5b1ed3e6e47784816e522c501bc7e2bd4c97a`.
- Production read-only audit documentation is in `docs/production-definer-rls-audit.md` (commit `98738086a0b7e7224079d21fbf299b871ab36e1a`).
- CI for the new test commit has not completed at the time of this update. Push workflow `Subscription Onboarding and Review PostgreSQL Check` is queued; PR event workflow runs were not yet listed. Mark verification pending until the relevant PostgreSQL integration workflow reports success.
- No production changes, merge or deployment. PR #13 remains open/draft.
- Next: verify the new PostgreSQL test in CI, then add coverage for invalid cross-business staff provisioning and continue the remaining end-to-end recovery/import design.


### 2026-12-21 — Staff permission negative-case PostgreSQL tests passed

- GitHub Actions run `50847028890` (Supabase Migration Syntax Check) for application/test commit `ea0ca37168254506ff09e26a2608ee92e11d8fec` completed these critical steps successfully:
  - Parsed every Supabase migration and checked unique version ordering.
  - Prepared the disposable PostgreSQL fixture.
  - Applied `20261221080000_staff_module_permissions.sql`.
  - Ran `supabase/tests/staff_permissions_postgres.test.sql`, including new cross-business branch mismatch, inactive branch, and cross-business staff provisioning denial cases.
  - Ran `supabase/tests/staff_permissions_migration.test.js`.
- At status capture, the same workflow was still installing app dependencies; its full `npm test` and `npm run build` steps were pending. The separate Build workflow had already completed successfully for this same test commit, including application tests and production build.
- Separate PR workflows for this test commit: Build success, Subscription PostgreSQL success, Edge Function type check success; POS/Purchase, Cloud Stock Transfer, Cloud Backup, Business Settings RLS and Migration Syntax were still running at last check. Verify the latest exact statuses before claiming all eight are green.
- Latest application/test commit: `ea0ca37168254506ff09e26a2608ee92e11d8fec`; latest branch head at this note was the documentation update `03634b86f53f5b07075de021b1be7841c332cc36`.
- No production changes, merge or deployment. PR #13 remains draft.


### 2026-12-21 — Legacy recovery staging/import design completed (design-only)

- Re-fetched current PR #13 and branch before work. PR #13 remains open, draft and unmerged. Active branch: `integration/subscription-licensing-review`.
- Added `docs/legacy-recovery-staging-design.md`, commit `73ccd47c47bd7b282cf3fefd7345414b54f8e313`. It specifies an owner-only stage/analyze/resolve/commit lifecycle; server-side archive validation; explicit business and active branch; parent-group owner authorization; private staging/audit records; source and decision digests; preview invalidation; idempotency; concurrency locks; transaction rollback; source retention; and a required negative/concurrency/rollback test matrix.
- Updated `docs/legacy-recovery-schema-audit.md`, commit `80e0fc8ad167b1b586d5b9b1b616dc8a6c4ae40a`, with additional read-only live schema evidence for sales, sale items, sale payments and product stock trigger behavior.
- Important recovery blocker retained: legacy aggregate received/remaining/change values do not prove historical payment method or receiver. Do not fabricate `sale_payments`, cash-ledger events or customer credits. First import release must keep historical sale snapshots separate from current cash and stock movements.
- Confirmed the new cross-business branch mismatch, inactive branch, and cross-business staff-provisioning denial cases in `supabase/tests/staff_permissions_postgres.test.sql`. The PostgreSQL workflow successfully parsed all migrations, prepared the disposable fixture, applied the staff-permission migration, ran the PostgreSQL regression tests and ran the permission migration Node tests.
- Re-checked all eight required PR workflows for test commit `ea0ca37168254506ff09e26a2608ee92e11d8fec`: all eight completed/success — Build, Migration Syntax, Cloud Stock Transfer, Business Settings RLS, Subscription Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL and Cloud Backup Export.
- Latest test commit: `ea0ca37168254506ff09e26a2608ee92e11d8fec`. Latest documentation commit before this status update: `80e0fc8ad167b1b586d5b9b1b616dc8a6c4ae40a`.
- No operational legacy import/staging code was enabled. No production SQL/DDL, data, grants, RLS, settings, merge or deployment was changed. The archive remains preview-only.
- Next: inspect the remaining legacy archive producers and cloud read/report expectations, then build a disposable-only staging schema and test harness. Do not implement or deploy the operational import until historical payment policy and the full mapping/test matrix are resolved.


### 2026-12-21 — Cloud historical receipt reporting compatibility fix

- Inspected active cloud sales loader, invoice view, reports and live `commit_pos_sale` function definition.
- Confirmed cloud POS stores `sales.received` as the applied amount after change has already been deducted; `change_amount` is stored separately. Legacy local sales may store tender received and need change deducted.
- Found a report edge case: `calculateReceivedForPeriod` deducted change from every sale. For cloud invoices identified by `cloudSaleId` that have no payment-history rows, this deducted change a second time and understated the historical applied receipt.
- Updated `src/paymentReportUtils.js` to deduct change only for legacy local sales; cloud sale records use their already-applied `received` amount.
- Added regression tests in `tests/paymentReportUtils.test.js` for cloud invoices both with and without payment-history rows. Existing legacy cash-change tests remain unchanged.
- Application/test commits: `ad45953279373eed6f6a1d585fc8409b64d39d3d` and `a6c5b0001354d97f21660c0abe7f52cfdc73cc97`.
- Updated `docs/legacy-recovery-staging-design.md` with verified POS receipt semantics and invoice/report compatibility evidence; docs commit `b90ebec499e08972254e378505e2c47408d5d001`.
- CI for test commit `a6c5b0001354d97f21660c0abe7f52cfdc73cc97`: Edge Function type check completed successfully. Build, Migration Syntax, Cloud Stock Transfer, POS/Purchase PostgreSQL, Business Settings RLS, Subscription PostgreSQL and Cloud Backup Export were in progress at last check. Verification remains pending until all eight finish.
- No production database or business records changed. No merge or deployment. PR #13 remains draft. Legacy archive remains preview-only.
- Next: verify the receipt-reporting regression tests and full CI; continue reviewing all remaining legacy archive producers and build only a disposable staging-schema/test harness until accounting and authorization tests are complete.


### 2026-12-21 — Receipt reporting fix fully CI-verified

- The cloud historical receipt reporting change is complete and verified.
- Application implementation commit: `ad45953279373eed6f6a1d585fc8409b64d39d3d`.
- Regression test commit: `a6c5b0001354d97f21660c0abe7f52cfdc73cc97`.
- `tests/paymentReportUtils.test.js` now proves cloud sales with and without detailed payment rows retain their applied receipt value even when change is recorded. Existing legacy local sale tests still prove tender change is deducted for legacy local data.
- GitHub Actions for exact test commit `a6c5b0001354d97f21660c0abe7f52cfdc73cc97`: all eight required PR workflows completed/success — Build, Migration Syntax, Cloud Stock Transfer, Business Settings RLS, Subscription Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL and Cloud Backup Export. The Build job completed application tests and build output verification; POS/Purchase PostgreSQL integration also passed.
- Updated `docs/legacy-recovery-staging-design.md` to record the verified cloud POS applied-receipt semantics and the report fix. Latest design documentation commit: `f96fbbed1763af6b90a9f6902391a8b6bda93b38`.
- Latest branch head before this status update: `f96fbbed1763af6b90a9f6902391a8b6bda93b38`. PR #13 remains open, draft and unmerged.
- No production database changes, merge or deployment. Legacy archive import remains disabled/preview-only.
- Next: continue complete legacy producer inventory and acceptance review, then implement only a disposable PostgreSQL staging/import test harness. Do not deploy operational recovery without resolved payment policy, complete mapping, owner authorization tests, rollback/idempotency tests and separate owner approval.
### 2026-12-21 — Legacy producer provenance review
- Inspected the complete recursive integration-branch Git tree (231 files) and the remaining legacy-looking source modules.
- Confirmed active operational entry remains `src/main.jsx` → `src/App.jsx`; active Sales, Inventory, Customers, Reports and invoice reads use authenticated cloud loaders/RPCs.
- Identified a provenance limitation in the earlier recovery schema audit: root `Sales.jsx` and deeply nested `src/src/src/src/src/Inventory.jsx` are orphaned code remnants and each references a relative `./storage.js` file that is missing at the expected path. `src/src/App.jsx` and `src/src/src/src/storage.js` are also orphaned. The remnants show candidate legacy field names but do not prove an executable historical producer or every actual archive's schema.
- Corrected `docs/legacy-recovery-schema-audit.md` to qualify these shapes as code evidence, not runtime-verified schema; added the 231-file producer inventory and the requirement to reconcile a real owner-provided archive before any import. Commit: `0bdb213ef5d75a2643436437938c1086132e17b8`.
- Updated `docs/legacy-recovery-staging-design.md` to add this producer-provenance blocker. Commit: `1afe6ef37e56b40f32a5b54abfda5b1b5ee2b211`.
- The receipt-reporting fix and its two cloud regression tests remain fully verified by all eight required PR workflows for code/test commit `a6c5b0001354d97f21660c0abe7f52cfdc73cc97`. Later commits in this pass are documentation-only.
- PR #13 remains open/draft/unmerged. No operational recovery import has been implemented; the existing archive review remains preview-only. No production SQL, business data, merge or deployment was changed.
- Next: keep the import gate closed until a real archive can be reconciled; meanwhile continue independent application acceptance testing and audit active cloud read/write workflows. Any owner-supplied archive must be treated as sensitive business/customer data and reviewed without exposing its contents in logs or documentation.


### 2026-12-21 — Local cleanup preserves device identity

- Reviewed `src/storage.js` `clearBusinessData()` against the existing device-local backup/restore rules.
- Found that the helper's cleanup filter removed every `alsyed_suite_*` key except account/session/recovery keys. If invoked, it would also erase selected-branch preference, invoice/printer preferences and the per-business `alsyed_suite_device_*` license identity.
- Updated `clearBusinessData()` to preserve `alsyed_suite_selected_branch`, `alsyed_suite_invoice_settings` and every `alsyed_suite_device_*` key while still removing business records, branch caches and business settings cache.
- Added `tests/storage.test.js` regression coverage proving business records/cache are removed while device-local branch, invoice and license identity survive.
- Code commit: `13d7693faede2ad02fcb1aca4cfef6de58d54c4f`; test commit: `92d9168f4488881f32f801c988a8522767ffe05f`.
- CI for test commit `92d9168f4488881f32f801c988a8522767ffe05f` has been queued; verification is pending. Do not report it as passed until all eight required PR workflows finish.
- No production changes, merge or deployment. PR #13 remains open/draft. Legacy recovery remains preview-only.


### 2026-12-21 — Direct REST delete confirmation hardening

- Reviewed active direct REST mutation boundaries and compared them with production RLS and PR #13's action-specific staff-permission migration.
- Confirmed branch create/update/deactivate and product category CRUD are business-admin-only through both active UI boundaries and production RLS. Confirmed vouchers and suppliers have matching action-specific staff RLS policy rewrites in the draft migration; these finer-grained policies are not yet live in production.
- Found that `deleteCloudSupplier` and `deleteCloudInventoryCategory` previously returned success even if RLS/filtering resulted in zero deleted rows. Updated both to use `Prefer: return=representation` and require exactly one deleted row before returning success.
- Added mocked request tests for supplier delete success and no-row/RLS-denial behavior.
- Implementation commit: `ae0c12216956140e95ea956eadd3c8371214a1cd`; regression test commit: `39a0021c9a12196e88870e6bb94418fe94a89521`; audit documentation commit: `f960d5a19b4df060a5c8c4176c156b1f1be04f46`.
- CI for the latest test commit was queued at the time of this update. Verification is pending until all eight required PR workflows complete successfully.
- No production policy, grant, row, setting or migration changed. PR #13 remains open/draft; no merge or deployment. Legacy recovery remains preview-only.
- Next: verify the current CI, then continue active mutation/read-model acceptance review and add missing direct-REST regression coverage where needed.


### 2026-12-21 — Category delete confirmation regression coverage

- Added mocked authenticated REST tests for `deleteCloudInventoryCategory`, covering a successful one-row deletion and an RLS/filter result with zero deleted rows.
- Both supplier and category deletion now require a representation row before the client reports success; voucher deletion already had this response check.
- Test commit: `c2d7a81b661eb425a7c36738d54504994cb36423`.
- CI for this latest test commit has started; the first four workflow runs were queued at status capture. Full verification remains pending.
- No production changes. PR #13 remains draft/unmerged; no deployment.


### 2026-12-21 — Branch creation response verification

- Active Branch Management awaited `createBusinessBranch()` but did not inspect its return value; the helper returned `null` when a REST insert returned no representation, allowing the UI to display a success message without a confirmed row.
- Updated `createBusinessBranch()` to require exactly one returned branch row and throw if RLS/filtering yields no inserted row.
- Added mocked REST tests for successful branch creation and zero-row/RLS denial.
- Implementation commit: `5aa88b19826892c1a94a52360d3404f5aa0ea709`; test commit: `750e7e340c9e9268f2e827d91ad1096e77845264`; security audit doc commit: `5ba2ece566e1fad5ed1d6f2b4d7192921142a387`.
- CI for latest test commit is pending; do not report passed until all eight required PR workflows finish.
- No production changes, merge or deployment. PR #13 remains draft/unmerged.


### 2026-12-21 — Direct REST mutation confirmation fixes CI-verified

- For test commit `750e7e340c9e9268f2e827d91ad1096e77845264`, all eight required PR workflows completed successfully:
  1. Al Syed Business Suite Build
  2. Supabase Migration Syntax Check
  3. Cloud Stock Transfer Check
  4. Business Settings PostgreSQL RLS Check
  5. Subscription Onboarding and Review PostgreSQL Check
  6. Supabase Edge Function Type Check
  7. POS and Purchase PostgreSQL Integration Check
  8. Cloud Backup Export Check
- The Build workflow completed `npm test` and `npm run build`. The Migration Syntax workflow completed staff-permission PostgreSQL fixture/migration tests, Node regression tests, app tests and build. POS/Purchase and Cloud Stock Transfer PostgreSQL integration tests, app tests and builds also passed.
- Regression coverage now includes supplier delete and category delete response validation, branch create response validation, cloud applied-receipt reporting, device-local storage cleanup preservation, and cross-business/inactive-branch staff access denial.
- Code/test commits in this workstream: `13d7693faede2ad02fcb1aca4cfef6de58d54c4f`, `92d9168f4488881f32f801c988a8522767ffe05f`, `ae0c12216956140e95ea956eadd3c8371214a1cd`, `39a0021c9a12196e88870e6bb94418fe94a89521`, `5aa88b19826892c1a94a52360d3404f5aa0ea709`, `750e7e340c9e9268f2e827d91ad1096e77845264`.
- PR #13 remains open, draft and unmerged. Latest branch head before this status update: `e3ff8282a5eb06e4d1d0cce2a89d7c53f866dc55`.
- No production SQL, grants, RLS, settings or business data changed. No merge or deployment. Legacy recovery import remains disabled and preview-only.
- Next: continue full end-to-end acceptance and authorization review of the remaining operational workflows; keep the recovery import gate closed until actual archive provenance, complete mappings and historical payment policy are resolved.


### 2026-12-21 — Dedicated returns/refunds/exchanges PostgreSQL integration suite added

- Added disposable fixture `supabase/tests/sales_returns_exchanges_postgres_fixture.sql`, reusing only synthetic transaction schema and adding the auth/composite-key fields required by the real migrations.
- Added `supabase/tests/sales_returns_exchanges_postgres.test.sql` covering:
  - Partial return applied against invoice due, stock restoration and invoice totals.
  - Return idempotent replay and over-return rejection.
  - Refund pending state, separate payout ledger entry, idempotent payout replay and mismatched refund replay rejection.
  - Exchange returned/replacement stock, invoice balance, additional payment and cash ledger.
  - Exchange idempotency replay.
  - Excess return value issued as customer store credit without a cash receipt.
  - Insufficient replacement stock failure rolls back returned stock, sale-line changes, exchange header and idempotency request.
- Extended `.github/workflows/transaction-postgres-check.yml` with a second isolated PostgreSQL job that applies the actual store-credit, returns, exchange, balance-hardening and refund-ledger migrations, then executes the new integration suite.
- Workflow change commit: `86166a7b69fdef64717eb9b4ee24abad853788e1`.
- Latest PR CI has started; the eight existing workflow checks are in progress/queued. The new returns/exchanges job runs inside the POS/Purchase PostgreSQL workflow and must pass before this milestone is marked verified.
- No production database or business data changed. All tests use disposable PostgreSQL fixtures. PR #13 remains draft/unmerged.


### 2026-12-21 — Returns/refunds/exchanges PostgreSQL suite passed

- The new `sales-returns-exchanges-postgres` job inside the existing POS/Purchase PostgreSQL workflow completed successfully on the isolated PostgreSQL 16 service.
- It successfully prepared the synthetic fixture, applied migrations `202612200009`, `202612200010`, `202612200011`, `202612210001`, `202612210002`, and `202612210022`, then ran `supabase/tests/sales_returns_exchanges_postgres.test.sql`.
- Verified partial return against invoice due, returned stock restoration, invoice balance, idempotent return replay, over-return rejection, pending refund, one-time refund ledger payout, mismatched refund replay rejection, exchange stock movement, extra cash receipt, store-credit issuance without cash receipt, idempotent exchange replay, and full rollback on insufficient replacement stock.
- For workflow/test commit `86166a7b69fdef64717eb9b4ee24abad853788e1`, all eight required PR workflows completed/success: Build, Migration Syntax, Cloud Stock Transfer, Business Settings RLS, Subscription Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL (including the new returns/exchanges job), and Cloud Backup Export.
- Test fixture: `supabase/tests/sales_returns_exchanges_postgres_fixture.sql`; integration test: `supabase/tests/sales_returns_exchanges_postgres.test.sql`; workflow update: `.github/workflows/transaction-postgres-check.yml`.
- Latest workflow change commit: `86166a7b69fdef64717eb9b4ee24abad853788e1`. Latest branch head before this status update: `a0374f43f9d15840e088b00ca50ef5bc0af081b7`.
- PR #13 remains open/draft/unmerged. No production migration, SQL, grant, policy, setting or business data changed. No merge or deployment.
- Next: extend return/exchange tests with permission-denial and cross-business cases, then continue end-to-end acceptance of cash register, vouchers, customer credit and subscription access. Keep production untouched until explicit approval.


### 2026-12-21 — Returns/exchanges authorization negative cases added

- Strengthened the disposable returns/exchanges fixture's `has_branch_access` helper to require the exact branch/business pair, an active branch and the current authenticated user's action permission, matching the production authorization boundary.
- Added synthetic second-business/branch fixtures and negative tests for inactive-branch return, cross-business branch ID on both return and exchange RPCs (including a deliberately mismatched permission fixture row), and missing create permission on both RPCs.
- These cases prove authorization is checked before any return/exchange transaction is recorded. All use synthetic data only.
- Fixture update commit: `dc431b77c238d593a8cab8a143eea4794f08f98e`; regression test commit: `b8bc06e1ddd62685bd8a16ba884ebf8793e85ee9`.
- CI for the latest negative-case test commit is pending. The previous baseline suite passed; do not claim the expanded matrix is verified until the new workflow finishes.
- Production remains untouched; PR #13 remains draft/unmerged.


### 2026-12-21 — Returns/exchanges authorization suite fully CI-verified

- Expanded the new PostgreSQL suite with inactive-branch, cross-business branch ID and missing action-grant denial tests for both return and exchange RPCs. The fixture's authorization helper now checks the exact branch/business pair, branch active state and authenticated user's action grant.
- All new negative cases passed, including a deliberately mismatched branch-permission fixture row. Rejected operations left no transaction records.
- GitHub Actions for test commit `b8bc06e1ddd62685bd8a16ba884ebf8793e85ee9`: all eight required PR workflows completed successfully — Build, Migration Syntax, Cloud Stock Transfer, Business Settings RLS, Subscription Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL (including returns/exchanges second job), and Cloud Backup Export.
- The POS/Purchase workflow's two jobs both passed: existing POS/Purchase integration and the new sales-returns-exchanges PostgreSQL suite. Application tests and build output verification also passed.
- Updated `docs/branch-permission-security-audit.md` with the new integration evidence; documentation commit: `89093594d5ccbe89eda42b4e6fe2b06d6ace95ad`.
- Test commit: `b8bc06e1ddd62685bd8a16ba884ebf8793e85ee9`; latest branch head before this status update: `89093594d5ccbe89eda42b4e6fe2b06d6ace95ad`.
- PR #13 remains open/draft/unmerged. No production migrations, grants, RLS, settings or business data changed. No merge or deployment.
- Next: continue acceptance tests for cash register, customer credit, vouchers and subscription entitlements. Keep all production changes gated behind explicit owner approval.


### 2026-12-21 — Store-credit idempotency defects fixed; expanded tests queued

- Reviewed the actual production `issue_customer_store_credit` and `redeem_customer_store_credit` definitions with read-only SELECTs.
- Found optional-reference replay defect: issue generated a random reference but compared the persisted generated value to NULL on retry. A successful first request with a lost response could not be acknowledged. New migration assigns a deterministic reference from the idempotency key before replay comparison and stores the same value.
- Found redemption replay did not compare the original note. New migration adds note equality while retaining the branch check introduced by migration `202612210030_store_credit_retry_integrity_guards.sql`.
- Added `supabase/migrations/20261221120000_harden_store_credit_idempotency_replay.sql`.
- Extended `supabase/tests/sales_returns_exchanges_postgres.test.sql` with optional-reference issue/replay, changed issue payload rejection, redemption balance/invoice update, replay, changed-note rejection, over-redemption rejection and proof that store-credit issue/redemption creates no cash-ledger event.
- Updated transaction PostgreSQL workflow to apply migration 030 before the new migration and run the expanded integration test.
- Latest migration commit: `ba0297700bda7acda3f99a63772a6f8f500feaca`; test commit: `ded69a457796248fb83399436c0e49d713779dba`; workflow commit: `60e79c8a31d255df2443a1086559c8ca1e2a86a6`.
- CI for migration commit `ba0297700bda7acda3f99a63772a6f8f500feaca` has been queued; verification pending. The prior return/exchange authorization suite passed all eight workflows, but this new store-credit migration and its expanded tests must pass separately.
- No production SQL, migration, grant, RLS, setting or business data changed. PR #13 remains draft/unmerged.


### 2026-12-21 — Store-credit migration order aligned with production sequence

- Finalized the store-credit retry migration so the optional reference is deterministically assigned to `v_reference` before the replay comparison, not only at insert time. The stored row and replay payload now compare the same value.
- The redemption guard adds note equality on top of the existing branch equality introduced by migration 030.
- Reordered the disposable PostgreSQL workflow to apply migrations in version order: store credit 009, returns 010, return idempotency 011, exchange 001, exchange hardening 002, refund guard 022, store-credit retry guard 030, then new idempotency migration 1200.
- Workflow commit: `2d407a7e41c79f2c34309757278d0933bdaf2935`. All eight PR workflows have been queued for this exact head; final verification is pending.
- No production changes. PR #13 remains draft/unmerged.


### 2026-12-21 — Store-credit migration CI failure diagnosed and corrected

- The first disposable PostgreSQL run for `20261221120000_harden_store_credit_idempotency_replay.sql` failed before applying the migration because the `v_redeem_old` text literal closed with the wrong dollar-quote tag (`$new$` instead of `$old$`).
- Retrieved the exact failed GitHub Actions job log, identified the parser error and corrected the quote terminator.
- Fix commit: `4d0f527fdff6e5de7738c77b9ce9dd35a99b8f23`.
- The failed run did not reach the new integration test. The corrected migration is queued for a fresh PostgreSQL run; verification remains pending.
- No production SQL or data was touched. The failure occurred only in the disposable CI database.


### 2026-12-21 — Store-credit idempotency migration and tests passed

- Fixed the first CI-only SQL quoting failure in migration `20261221120000_harden_store_credit_idempotency_replay.sql`; the failed attempt was isolated to disposable PostgreSQL and made no production changes.
- Corrected migration now applies after existing store-credit retry guard migration 030 and uses deterministic reference assignment before idempotency comparison.
- The expanded returns/exchanges PostgreSQL integration suite successfully applied migrations 009, 010, 011, 001, 002, 022, 030 and 1200 in version order.
- Verified optional-reference issue replay, deterministic reference, changed issue payload rejection, redemption atomic invoice/credit update, idempotent redemption replay, changed-note rejection, over-redemption rejection, and no cash-ledger events for store-credit issue/redemption.
- Exact workflow/test commit: `4d0f527fdff6e5de7738c77b9ce9dd35a99b8f23`. All eight required PR workflows completed successfully: Build, Migration Syntax, Cloud Stock Transfer, Business Settings RLS, Subscription Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL (including returns/exchanges/store credit job), and Cloud Backup Export.
- Updated `docs/branch-permission-security-audit.md` with the passing evidence; documentation commit: `5aaceb7bc6a5930adad33f6bbe4f2f5c38eba365`.
- PR #13 remains open/draft/unmerged. Latest branch head before this status update: `5aaceb7bc6a5930adad33f6bbe4f2f5c38eba365`.
- No production SQL, migration, grants, RLS, settings or business data changed. No merge or deployment.
- Next: continue the cash register end-to-end authorization and ledger idempotency acceptance tests, then review voucher lifecycle and subscription entitlement edges.


### 2026-12-21 — Cash register idempotency and PostgreSQL acceptance suite added

- Added `supabase/migrations/20261221130000_cash_request_idempotency_and_review_replay.sql`:
  - Cash request RPC now requires a stable idempotency UUID, takes a transaction lock, compares branch/type/amount/reason/notes/caller, and returns the original pending/approved/rejected request on exact replay.
  - Approval replay now verifies the expected cash-ledger entry type, unchanged review note and ledger existence. Historical approved requests without a ledger raise a manual-reconciliation error rather than being reported as posted.
- Updated `src/supabase.js` to pass/validate request idempotency keys and require a ledger entry ID for approved review responses.
- Updated `src/CashRegister.jsx` to retain request and opening-balance keys for same-payload retries and show the persisted status on replay.
- Added client regression tests in `tests/supabaseCloudTransactions.test.js`.
- Added disposable fixture/test `supabase/tests/cash_register_postgres_fixture.sql` and `supabase/tests/cash_register_postgres.test.sql`, covering request idempotency, payload mismatch, staff/admin review boundaries, approval ledger exactly once, rejected requests with no ledger, historical approved-without-ledger guard, opening balance replay/duplicate method, summary totals and daily closing variance/duplicate/future-date checks.
- Added third `cash-register-postgres` job to `.github/workflows/transaction-postgres-check.yml`.
- Added `docs/cash-register-security-audit.md` with findings and remaining closing replay consideration.
- Code/migration/test/workflow commits: `085dfd72047e4edc2befb89e432f7a1d2eb26a88`, `a1a0420ca90513f3d6680f076fce2c90acd79ea4`, `16c3581fe647c94aba1f44d40299055458030584`, `a4346eca83665e5b6ca1926756b8b6734f996942`, `19b8e5c1569ab3085a7b3a80558421884956d92c`, `c9d93a1313cd35e3bf888dbcd6dbda149d28f0ad`, `da9c6c29105b43bd23da2f10e74b6ba9f3087cfe`.
- CI for the latest code/test/workflow state is pending. Do not mark cash register acceptance as verified until all required workflows and the new third PostgreSQL job pass.
- No production SQL, migrations, grants, RLS, settings or business data changed. PR #13 remains draft/unmerged.


### 2026-12-21 — Cash register idempotency and ledger acceptance fully passed

- New cash request idempotency/replay migration `20261221130000_cash_request_idempotency_and_review_replay.sql` applied successfully in disposable PostgreSQL.
- Cash register PostgreSQL job passed: stable request key create/replay, mismatched payload rejection, staff review denial, admin approval and exactly-one ledger event, approval replay with ledger verification, changed review note rejection, conflicting decision rejection, rejected request with no ledger, legacy approved request without ledger blocked for manual reconciliation, opening balance replay/duplicate-method guard, branch ledger summary totals, daily closing variance, duplicate close and future-date rejection.
- Client tests passed for cash request idempotency payload, approved review requiring ledger ID, and opening-balance caller-supplied retry key. UI reuses stable request/opening keys for same-payload retries and reports the stored request status accurately.
- GitHub Actions for code/test commit `da9c6c29105b43bd23da2f10e74b6ba9f3087cfe`: all eight required PR workflows completed successfully — Build, Migration Syntax, Cloud Stock Transfer, Business Settings RLS, Subscription Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL (all three jobs: transaction, returns/exchanges/store credit, cash register), and Cloud Backup Export.
- Updated `docs/cash-register-security-audit.md` with CI verification; docs commit: `f9ce9d85c3dc317c291fd3c37946b1e9b7067ca0`.
- Latest code/test commit: `da9c6c29105b43bd23da2f10e74b6ba9f3087cfe`. Latest branch head before this status update: `f9ce9d85c3dc317c291fd3c37946b1e9b7067ca0`.
- PR #13 remains open/draft/unmerged. No production SQL, migrations, grants, RLS, settings or business data changed. No merge or deployment.
- Resolved daily-closing retry limitation: exact same business/branch/date + normalized counted balances + note now returns the original immutable closing snapshot with `replayed=true`; changed amounts or notes are rejected. A later ledger event does not alter the replayed snapshot. Added migration `20261221160000_cash_closing_idempotency_replay.sql` and disposable PostgreSQL coverage.
- Next: review voucher redemption/issue idempotency and subscription entitlement edge cases; keep production untouched until explicit approval.



### 2026-12-21 — Prevent deletion of redeemed vouchers

- Reviewed the voucher schema and UI. `voucher_redemptions.voucher_id` references `vouchers.id` without cascade deletion, so a voucher that has been redeemed is part of transaction audit history and cannot safely be deleted.
- Updated `src/voucherValidationUtils.js` with `isVoucherUnusedForDeletion`: deletion is permitted only when the usage count is a valid integer equal to zero; missing counts default to zero, while malformed or negative counts fail closed.
- Updated `src/Vouchers.jsx` to disable Delete for redeemed vouchers and show "Redeemed — deactivate instead". Existing edit/deactivate behavior remains available.
- Added regression coverage in `tests/voucherValidationUtils.test.js` for unused, redeemed, multiple-use, negative and malformed counts.
- Commits: utility `7ee0de927054087dc92c5734fe393e174d071f54`; UI `c9bfe7c2fe7d653897323d8bed0f31ad0d6fee7e`; tests `aa1da5ae5c6aaa478171acb93a40ff1e7a375a31`.
- All eight required PR #13 workflows for test commit `aa1da5ae5c6aaa478171acb93a40ff1e7a375a31` have been queued; verification is pending. The app test and build have not yet been reported successful for this change.
- No database schema, production SQL, business data, permissions, merge or deployment was changed.
- PR #13 remains open/draft/unmerged. Latest branch head at this update: `aa1da5ae5c6aaa478171acb93a40ff1e7a375a31`.
- Next: verify all eight workflows, then continue voucher redemption authorization/idempotency and subscription entitlement acceptance. Daily closing duplicate submission remains safe but currently rejects a replay instead of returning the original closing report.


### 2026-12-21 — Redeemed voucher deletion guard passed CI

- GitHub Actions for code/test commit `aa1da5ae5c6aaa478171acb93a40ff1e7a375a31` completed with all eight required PR workflows **success**:
  1. Al Syed Business Suite Build
  2. Supabase Migration Syntax Check
  3. Cloud Stock Transfer Check
  4. Business Settings PostgreSQL RLS Check
  5. Subscription Onboarding and Review PostgreSQL Check
  6. Supabase Edge Function Type Check
  7. POS and Purchase PostgreSQL Integration Check (all three jobs passed, including cash register, returns/exchanges/store credit and POS/purchase)
  8. Cloud Backup Export Check
- The Build workflow passed its storage test step and production build; POS/Purchase workflow passed its application test/build steps; Migration Syntax workflow passed the migration parser and staff permission PostgreSQL/Node tests. Voucher utility regression tests are included in the application test suite.
- The voucher delete guard is therefore CI-verified. Used vouchers remain in redemption audit history and can be edited/deactivated; unused vouchers can still be deleted.
- Latest branch head before this status-only update: `c3144f46d94743c71fb4d146dd67b004e1d61ccb`. PR #13 remains open/draft/unmerged.
- No production SQL, migrations, grants, RLS, settings, business data, merge or deployment changed.


### 2026-12-21 — Voucher POS integrity hardening and integration coverage added

- Read-only production audit found zero voucher rows, zero normalized duplicate codes, zero invalid codes and zero branch/business mismatches. Existing production voucher policies remain admin-managed; action-specific staff voucher permissions in PR #13 are not yet live.
- Added migration `20261221140000_harden_voucher_integrity.sql`:
  - Requires uppercase normalized voucher codes and a unique normalized code per business/branch.
  - Replaces branch-only FK with composite `(branch_id,business_id)` reference to the owning branch.
  - Adds trigger protection so authenticated direct REST writes cannot alter server-managed `used_count`, voucher identity/branch or creation timestamp; POS SECURITY DEFINER can still increment use count.
  - Aligns voucher expiry with Asia/Karachi business date rather than database-session `current_date` (no per-business timezone setting exists yet).
- Extended transaction fixture with auth/admin helpers, branch composite key and sale_date required by the voucher POS migration.
- Extended POS PostgreSQL tests for voucher discount, loyalty points, redemption row, max-use enforcement, idempotent retry, expired voucher, invalid/duplicate codes, mismatched branch/business and direct used_count update denial.
- Updated `.github/workflows/transaction-postgres-check.yml` to apply voucher migration 002 and hardening migration 1400 in order.
- Added `docs/voucher-security-audit.md` with production audit, changes and timezone limitation.
- Latest test/code commits: `d04c7aa0e1dadd5119afbb03c210b82ec63cea3b`, `56668a8a4d21c88fcf0c884dcd42562e34867024`, `9d8cf3f16585c677631e38ed753daea140ea5d66`, `217cb85054586d4c054cb950768e654589e9a34e`, `ee66979500f90bb614548d3cb6cac16965cdc19c`; workflow commit: `cc8b8a6e894abf1864b89f38e17688af8435f8a7`.
- CI for the latest voucher migration/test/workflow state is pending. Do not mark voucher hardening verified until the PostgreSQL job, migration syntax, application tests and build all pass.
- No production SQL, migration, grant, policy, setting or business data changed. PR #13 remains draft/unmerged.


### 2026-12-21 — Voucher CI run exposed shared-fixture duplication; corrected

- The first CI run after adding voucher support failed in the cash-register fixture preparation because the shared transaction fixture had since gained `auth.users`, `branches_id_business_unique`, `test_business_admins` and `is_business_admin`; the cash fixture still recreated those same objects.
- Removed the duplicate auth/admin/branch declarations from `cash_register_postgres_fixture.sql`; it now reuses the shared fixture and adds only cash-specific membership/schema.
- Fix commit: `232e438827fe326f0fbc8094997ffebb56f1c902`.
- The failure occurred only while preparing the disposable cash PostgreSQL schema; no cash migrations or business records were applied in that failed job, and production remains untouched.
- CI for the corrected fixture and voucher suite is pending a fresh run.
### 2026-12-21 — Shared PostgreSQL fixture reuse corrected for all integration jobs
- After adding auth/admin helpers and branch composite key to the shared `transactions_postgres_fixture.sql` for voucher tests, found that the returns/exchanges fixture still recreated `auth.users` and `branches_id_business_unique`.
- Removed those duplicate declarations so the returns/exchanges and cash-register fixtures consistently reuse the shared auth/branch objects.
- Fix commit: `e6a9c844d6debbc4558188f601e77b6a953ab043`.
- The earlier voucher/cash run is still pending; the latest commit will trigger a fresh full CI matrix. No production changes.


### 2026-12-21 — Voucher redemption and subscription/device edge acceptance

- Reviewed voucher checkout and integrity paths in `src/Sales.jsx`, `src/Vouchers.jsx`, `src/voucherValidationUtils.js`, `202612200002_cloud_pos_voucher_loyalty_invoice.sql`, `20261221080000_staff_module_permissions.sql` and `20261221140000_harden_voucher_integrity.sql`.
- Confirmed server-side voucher lookup is scoped to the exact business and branch; checkout locks the voucher row; inactive, expired, over-limit and below-minimum vouchers are rejected; usage increment and redemption audit row are part of the atomic sale transaction; completed retries return the original sale; direct authenticated usage-count mutation is blocked. The staff-permission migration requires both `vouchers.view` and `vouchers.redeem` at the POS RPC boundary.
- Added PostgreSQL transaction regression cases for changed-payload voucher retry rejection and unauthorized voucher redemption. The unauthorized case asserts no sale, transaction request, stock change, redemption row or usage-count change.
- Added the missing `service_role` to the disposable transaction fixture and made its role creation idempotent. Corrected an existing sale-count assertion so it accounts for the separate customer-credit invoice sale in the same fixture.
- Reviewed subscription access, device licensing and entitlement code. Extended `supabase/tests/subscription_review_postgres.test.sql` to cover blocked reactivation of a previously licensed device after paid expiry, idempotent repeated deactivation, renewal approval after expiry with a fresh period starting now, device reactivation after renewal, and expired-trial activation denial. Adjusted the synthetic expired-trial timestamps to satisfy the existing trial-date constraint.
- CI initially exposed two test-fixture issues: missing disposable `service_role`, and a stale expected POS sale count. Both were corrected; the final latest PR head below passed all required workflows.
- Updated `transaction-postgres-check.yml` so the transaction acceptance workflow also runs on `integration/subscription-licensing-review`, rather than only the separate test branch.
- Code/test commits: `52bce4f618156c5f710c8a921f9c445b56db75fb`, `32c8a401eefd6c077bbf122bc6e67f572106d93f`, `6fed33c1f5023d3727956b50d585ec988a3b773a`, `2d6d9bb599e45db61522f34acb343e4e2bf5d47e`, `29a93f42adbcfb55140ee42b7aab0170231f38ae`, `75fafe3147337fafc0041992e4d5bdb21d0c542f`, `212def6c32f52a5599a14ac5a2334d9a356dfbf3`, `794d21d83977e5c1c201deea9f958fd84397ae89`.
- Exact latest code/test commit `794d21d83977e5c1c201deea9f958fd84397ae89`: all 8 required PR workflows completed successfully — Build, Migration Syntax, Cloud Stock Transfer, Business Settings RLS, Subscription Onboarding/Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL (all three jobs: transaction, returns/exchanges/store credit and cash register), and Cloud Backup Export (both jobs).
- Device licensing limitation documented in `docs/device-licensing-security-review.md`, commit `cfba9715836b8bb0716c21d5e85e1812e69ab7a0`: current device activation is checked at login, but periodic app refresh checks subscription only; an already-authenticated device is not immediately revoked after admin deactivation, and business writes are not cryptographically bound to a trusted device claim. Do not describe current licensing as immediate session revocation or tamper-resistant hardware binding.
- Legacy recovery archive remains strictly preview-only. No import/staging operation was enabled. No production migration, SQL write, grant, RLS, setting, business data, merge or deployment was performed.
- Remaining work: continue acceptance coverage for remaining active workflows and address the documented trusted device-session revocation limitation before production licensing claims. Keep PR #13 draft/unmerged and production untouched.


### 2026-12-21 — Expense and cash ledger acceptance tests added and passed

- Reviewed `src/Expenses.jsx`, `commitExpense` in `src/supabase.js`, and migrations `202612200006_atomic_expense_ledger.sql` and `202612210013_expense_retry_ledger_match_guard.sql`.
- Added an `expenses` table to the disposable transaction PostgreSQL fixture and applied both expense migrations in `.github/workflows/transaction-postgres-check.yml`.
- Extended `supabase/tests/transactions_postgres.test.sql` to verify atomic expense creation plus Money Out ledger evidence; exact idempotent replay with the same expense/ledger IDs and no duplicates; changed payment method rejection against original ledger evidence; changed amount rejection; retry rejection when the original ledger event is missing; denial for a staff user without branch create permission with no expense/ledger side effects; and no direct authenticated INSERT/UPDATE/DELETE privileges on immutable expense records.
- Latest code/test commit: `a74adac2d45300abbc7cc8a34e31abbb979c9091`.
- Exact latest PR head `a74adac2d45300abbc7cc8a34e31abbb979c9091`: all 8 required PR workflows completed successfully — Build, Migration Syntax, Cloud Stock Transfer, Business Settings RLS, Subscription Onboarding/Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL (transaction including expense, returns/exchanges/store credit and cash register jobs), and Cloud Backup Export. The separate push transaction workflow also passed all three PostgreSQL jobs.
- Expense tests use disposable PostgreSQL only. No production SQL/data, merge or deployment was performed.
- Remaining work: continue acceptance coverage for remaining active workflows and address the documented trusted device-session revocation limitation. Legacy recovery import remains disabled and preview-only; do not implement it until the real archive/schema mapping, historical payment policy and owner-authorized rollback/idempotency design are complete.


### 2026-12-21 — Voucher action-specific authorization verified

- Strengthened the disposable staff-permission PostgreSQL fixture so its `commit_pos_sale` stub reads the selected branch from the POS payload before evaluating action grants.
- Extended `supabase/tests/staff_permissions_postgres.test.sql` to execute the rewritten POS RPC and prove voucher redemption is rejected when both voucher grants are missing, when only `vouchers.view` is granted, and when only `vouchers.redeem` is granted. The call succeeds through the permission boundary only when both grants are present alongside `sales.create`.
- Exact test commit: `750e9a9fd2e92c413fadbb0badc3fcf7ec1baca1`.
- All 8 required PR workflows for this exact head completed successfully. The Migration Syntax Check executed the disposable PostgreSQL staff-permission fixture and reported `staff permission PostgreSQL integration checks passed`; Build, Stock Transfer, Business Settings RLS, Subscription Review PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL (all three jobs), and Cloud Backup Export also completed successfully.
- No production permissions, RLS, SQL, business data, merge or deployment changed. PR #13 remains draft/unmerged.
- Next: continue remaining business workflow acceptance and design trusted server-verifiable device-session revocation. Legacy recovery archive remains preview-only.


### 2026-12-21 — Voucher permission test CI retry

- Extended `supabase/tests/staff_permissions_postgres.test.sql` with a POS voucher authorization matrix: no voucher grants, `vouchers.view` only, `vouchers.redeem` only, and both grants. The first three cases must be denied by the server-side `commit_pos_sale` permission boundary; the final case exercises the allowed path.
- Updated the disposable staff-permission fixture's POS RPC stub to read the branch ID from the submitted payload before checking branch permission, so the test exercises the intended branch-scoped authorization path.
- Latest test commit: `750e9a9fd2e92c413fadbb0badc3fcf7ec1baca1`.
- Retried and inspected the GitHub PR checks for that exact commit. All 8 configured required workflows completed successfully: Build, Migration Syntax, Cloud Stock Transfer, Business Settings PostgreSQL RLS, Subscription PostgreSQL, Edge Function Type Check, POS/Purchase PostgreSQL (transaction, cash register and returns/exchanges/store credit jobs), and Cloud Backup Export (supplier-payment backup and export jobs).
- Important verification boundary: none of the 8 workflows is named or configured as a dedicated staff-permissions PostgreSQL workflow. The voucher authorization matrix was added to that suite, but this run does not independently prove that the staff-permission SQL test file was executed. Add/enable a dedicated workflow invocation for `staff_permissions_postgres_fixture.sql` and `staff_permissions_postgres.test.sql` before marking this new matrix CI-verified.
- No production database, merge or deployment was changed. Legacy recovery import remains preview-only.


### 2026-12-21 — Correction: staff voucher permission matrix was CI-verified

- Re-inspected the exact GitHub Actions run for test commit `750e9a9fd2e92c413fadbb0badc3fcf7ec1baca1` rather than relying on workflow-name assumptions.
- Pull-request run `50857907920` (Supabase Migration Syntax Check) completed successfully. Its job explicitly completed these steps: prepare disposable PostgreSQL schema; execute `20261221080000_staff_module_permissions.sql`; run `supabase/tests/staff_permissions_postgres.test.sql`; run staff-permission regression tests; run application tests; and build the application. Every step passed.
- Therefore the voucher authorization matrix (no voucher grants, `vouchers.view` only, `vouchers.redeem` only, and both grants) **was executed and passed** on disposable PostgreSQL. No separate workflow is required for this test suite; the existing Migration Syntax workflow already invokes it for PRs targeting `main`.
- This corrects the immediately preceding “Voucher permission test CI retry” entry, whose claim that the test file was not independently executed was incorrect. Retain the earlier entry as historical context, but this correction is authoritative.
- No production database, permissions, RLS, settings, business data, merge or deployment changed. PR #13 remains draft/unmerged.


### 2026-12-21 — Integration CI milestone verified

- Rechecked all 8 GitHub Actions PR workflows for integration commit `512fc92cec411cf2d7e9f1ef938558413e22db5d` after they finished.
- All 8 workflows completed successfully: Supabase Migration Syntax; POS and Purchase PostgreSQL Integration (transaction, returns/exchanges/store-credit, and cash-register jobs); application Build; Cloud Stock Transfer; Cloud Backup Export (including supplier-payment backup PostgreSQL); Subscription Onboarding/Review PostgreSQL; Business Settings PostgreSQL RLS; and Supabase Edge Function Type Check.
- This confirms the integration branch's current combined CI checks are green at that commit, including the staff-permission/voucher test invocation in Migration Syntax, expense/transaction tests, subscription/device licensing tests, and the listed integration workflows.
- No production database, live Supabase migration, business data, merge or deployment was changed. PR #13 remains draft/unmerged and the subscription review Edge Function remains undeployed.


### 2026-12-21 — Periodic device activation revalidation implemented (CI pending)

- `src/supabase.js` now exports `refreshBusinessDeviceActivation()`. While online, it checks the current browser/PWA device's activation row for the signed-in business and updates the cached session to `active` or `blocked` accordingly. Legacy/grandfathered businesses retain their prior path; offline sessions and transient network failures are not falsely revoked.
- `src/App.jsx` now runs that check with the existing 60-second subscription entitlement refresh. The existing restricted-access view responds when activation is revoked and restores access after successful reactivation.
- Updated `docs/device-licensing-security-review.md` to state the bounded-delay client-side detection and remaining limitation: direct REST/RPC writes are not yet cryptographically bound to a trusted device session. This is not immediate or tamper-resistant server-side revocation.
- Implementation commits: `59ded6bf83aaefe6f32fe47c1f32fc50746d102a` (App), `568dd6e5a4152824f18fc99adaf58e28f43cb4fc` (Supabase client), `d0cfbb0815cdb9e5c3aaec94f80f205464f05d4b` (security review). Combined branch content was re-fetched and confirmed present.
- CI for the final docs commit is running; do not mark this change verified until Build and relevant workflows complete successfully.
- No production migration, live database, business data, merge or deployment changed. PR #13 remains draft/unmerged.


### 2026-12-21 — Device revalidation test adjustment (verification rerun pending)

- The first CI run after the device refresh implementation exposed one outdated source-level assertion in `tests/businessDeviceLicensing.test.js`: it expected the previous timer callback name `refreshSubscription`, while the implementation now uses the combined `refreshEntitlements` callback.
- Updated the test to assert the combined 60-second refresh and explicitly check that device activation revalidation is wired into the app, that inactive/missing activations become blocked, and that legacy businesses are preserved.
- Test adjustment commit: `bd8253e3f4d47939bfba651421c39fae8ca7dd73`.
- The rerun has been triggered across PR workflows and the push-triggered PostgreSQL checks. Do not mark the device change CI-verified until these complete. The prior failure was a stale test expectation, not a runtime/build error; the failing job ran 245 tests with 244 passing and only this assertion failing.
- No production database, live Supabase migration, business data, merge or deployment changed. PR #13 remains draft/unmerged.

### 2026-12-21 — Device activation revalidation CI passed

- Rechecked GitHub Actions for exact code/test commit `bd8253e3f4d47939bfba651421c39fae8ca7dd73`.
- All 8 required PR workflows completed successfully: Build, Migration Syntax, Cloud Stock Transfer, Business Settings PostgreSQL RLS, Subscription Onboarding/Review PostgreSQL, Supabase Edge Function Type Check, POS/Purchase PostgreSQL Integration, and Cloud Backup Export.
- The Migration Syntax workflow explicitly executed the staff-permission PostgreSQL integration suite and application tests. The POS/Purchase workflow passed all three jobs: transaction (including expenses, POS/purchases and voucher integrity), cash register, and returns/refunds/exchanges/store credit. Cloud Backup Export passed both export and supplier-payment backup PostgreSQL jobs.
- The separate push-triggered POS/Purchase PostgreSQL run `50859738364` also passed all three jobs. Subscription push run `50859738290` passed.
- The earlier failing application assertion was stale: it expected the old timer callback name. The corrected test now verifies the combined 60-second entitlement/device refresh and activation-blocking behavior.
- At that checkpoint, device revalidation was only a **client-side, bounded-delay check**; production had no server-enforced device-session binding. This historical limitation is superseded by the draft implementation in the next section. Production remains on the earlier behavior until the new migration and app are approved and released.
- Status recorded on branch head `f295f5f9021ac6e800459bf4ddd655d8dfbe6b86`; this status-only update will create a new commit. PR #13 remains open/draft/unmerged.
- No production database, live migration, business data, merge or deployment changed.
- Next: design and test a server-verifiable device session with authorization enforced on business writes/RPCs/Edge Functions, preserving owner renewal/recovery access. Continue acceptance coverage for remaining business workflows. Legacy recovery import remains preview-only.

### 2026-12-21 — Server-enforced device sessions and stock-transfer guard; CI passed

- Added migration `20261221150000_server_device_session_enforcement.sql` (migration implementation commit `21368fbe137928a0105d26131bf7bb16cc3d5893`; later guard-lock and signup-context fixes are included in branch head).
- Added private `business_device_sessions` storage with SHA-256 token hashes, 256-bit random session tokens, 10-minute expiry, authenticated issuance, validation and sign-out revocation.
- Added database write triggers to 32 business-owned tables, including the later-created `stock_transfers` table. The guard validates the authenticated user, business membership, active subscription, token expiry/revocation and active device activation. It locks activation then session rows to serialize writes against device deactivation/sign-out.
- Updated the central API request helper to send the short-lived token through the existing `x-client-info` header for REST and Edge Function requests. All audited active business modules route cloud requests through this helper; no separate raw fetch paths were found in those modules.
- Updated the staff-invitation Edge Function: it checks the caller's session before invitation and revalidates the original admin, subscription and device session under database locks in the same transaction as the service-role membership write. The subscription-review Edge Function remains a billing/recovery path.
- Added foreground/focus refresh, 60-second token validation/refresh, and best-effort server revocation on sign-out. Legacy businesses without subscription rows retain their compatibility path.
- Added disposable PostgreSQL coverage for valid/missing/wrong/expired/revoked tokens, deactivation/reactivation, staff reuse, service-role staff assignment, anonymous REST writes, sign-out revocation and direct `stock_transfers` writes; source-level assertions cover app and Edge Function wiring.
- Latest relevant implementation commits: app sign-out `0d75dc34ad578fd906d95cbc68d3189135414716`; staff Edge Function `dc7c2471d45f354aaf54af4f1dfec1763ade1305`; PostgreSQL test `663b9e684ed2946fad4c5bd6e4938119ae9078a1`; source test `44b60cd32ea354a66c798426a2ccd6150a9a057d`; security review doc `52d1d69aa8442a59fb667fa6b5adc7e558af5f1e`.
- CI for exact integration head `085063590d2b8d4fd66defb5ebc485394d3fb4d6` completed with **15/15 check-runs successful and zero failures** (8 distinct required PR workflows plus the associated push-triggered integration jobs). The passing checks include migration syntax, subscription/device-session PostgreSQL, POS/purchase transaction PostgreSQL, cash-register PostgreSQL, sales returns/exchanges PostgreSQL, cloud stock transfers, cloud backup export and supplier-payment backup, business-settings RLS, Edge Function type check, and app tests/build. The transaction PostgreSQL job passed its SQL integration tests, 246 application tests and production build; the separate push transaction run also passed.
- Production Supabase was queried read-only only: PostgreSQL 17.12 and built-in SHA-256 plus `auth.role()`/`auth.jwt()` are available. No production SQL, migration, settings, data, deployment or Edge Function was changed.
- PR #13 remains draft/open/unmerged. Do not merge, deploy or apply the migration until all CI passes and the owner explicitly approves the production release sequence.
- Verification milestone complete: all 15 check-runs for integration head `085063590d2b8d4fd66defb5ebc485394d3fb4d6` passed with zero failures. Next: continue acceptance coverage for any business workflows not yet represented in disposable PostgreSQL tests; keep legacy recovery import preview-only. Device IDs remain browser/PWA installation identifiers, not hardware attestation.

### 2026-12-21 — Server-enforced device session integration CI passed

- Exact tested integration commit: `29f44d3becd4723ba2c1898354b82f4bebc27f20`.
- GitHub check-runs: **15 successful, 0 pending, 0 failed**. The PR and push-triggered PostgreSQL checks both completed.
- Verified: migration syntax; subscription/device-session PostgreSQL; POS/purchase transaction PostgreSQL; cash-register PostgreSQL; sales returns/exchanges PostgreSQL; cloud stock transfers; cloud backup export; supplier-payment backup; business-settings RLS; Edge Function type check; app tests and build.
- The disposable subscription PostgreSQL workflow applied the new server-device-session migration and passed its session lifecycle/security tests. The transaction workflow passed SQL tests, 246 application tests and build. Cash-register and returns/exchanges suites also passed.
- Production Supabase was checked read-only after CI: `business_device_sessions` table, `create_business_device_session` function and `enforce_active_business_device_session` trigger are all absent. This confirms the new migration has **not** been applied to production.
- PR #13 remains open, draft and unmerged. No production data, settings, migration, Edge Function deployment or Pages deployment changed.
- This is a code/CI milestone only, not production release approval. Do not merge, deploy or apply migrations without explicit owner approval.
- Next: continue remaining business-workflow acceptance review and identify gaps before any production rollout. Legacy recovery import remains preview-only.

### 2026-12-21 — Additional stock-transfer device guard and cloud backup regression tests

- A follow-up table audit found that `stock_transfers` was created after the earlier subscription entitlement guard migration and was missing from the new device-session trigger list. The stock-transfer RPC already updates guarded product and stock-movement rows, and direct table writes were revoked, but the transfer record now also has its own explicit device-session trigger.
- Added `stock_transfers` to the device-session trigger list (commit `3ba66d477710f92b94b8069c93f51362b3137275`).
- Added a minimal disposable fixture table and a PostgreSQL test proving direct stock-transfer record insertion is rejected without a device token and succeeds with a valid session (fixture commit `5bdd4e440dac1acab721519ee2f91512eb31eccd`; SQL test commit `1c4021dce949e89f8cffd053143055b9bd526871`).
- Added a source-level regression assertion for the stock-transfer guard (commit `085063590d2b8d4fd66defb5ebc485394d3fb4d6`).
- Added three cloud backup unit tests covering business scope/record counts/consistency warnings, malformed data rejection, and the explicit boundary that a cloud export archive is not accepted by the local browser restore function (commit `bd03abad8a1a8d0fd68e43abee2d289e4a7ac96e`).
- All 15 check-runs for the final code head `085063590d2b8d4fd66defb5ebc485394d3fb4d6` passed. This includes the subscription/device migration and SQL tests, all three POS/purchase PostgreSQL jobs, stock transfers, cash register, returns/exchanges, backup export, supplier-payment backup, business settings, migration syntax, Edge Function type check, and application build/tests.
- The application tests and build passed; no CI failures remain on this code head.
- Live Supabase was checked read-only: `business_device_sessions`, its issuance function, and the write-guard trigger remain absent. The new migration is still not applied to production.
- PR #13 remains open, draft and unmerged. No deployment, production migration, settings change or live business-data change was performed.

### 2026-12-21 — Daily cash closing exact-retry idempotency verified

- Added migration `20261221160000_cash_closing_idempotency_replay.sql`. The natural idempotency key is business + branch + Pakistan-local closing date; the stored normalized counted balances and note must match exactly for replay.
- An exact retry returns the original closing ID, system-balance snapshot, counted balances, variance and total variance with `replayed=true`. A changed counted amount or note is rejected; the original close row is never modified and duplicate rows cannot be created.
- The retry path returns the original snapshot even if later cash-ledger activity has occurred, avoiding a misleading recalculated report after a lost response.
- Updated `src/CashRegister.jsx` to tell the owner when the original report was recovered by replay rather than implying a new closing was created.
- Expanded `supabase/tests/cash_register_postgres.test.sql` to cover first-submit state, exact replay, stable original snapshot after a later ledger event, changed amount rejection, changed note rejection and one-row uniqueness.
- Added the migration to the isolated cash-register job in `.github/workflows/transaction-postgres-check.yml`.
- Relevant commits: migration `2b00fd0b610f23a581ef22124ebade4508a890ce`; PostgreSQL tests `b64f344f055d66989a63dc312908d9d44946aef8`; workflow `1adde2fe45706d09281b61ec970407fad7b3a4cd`; UI `34a26746bc39cd3a502460ced997079a9965e852`.
- Exact code head `b64f344f055d66989a63dc312908d9d44946aef8`: **15/15 check-runs passed, 0 pending, 0 failed**. The cash-register PostgreSQL job applied the new migration and passed the expanded daily-closing replay tests. The full POS/purchase, returns/exchanges, subscription, backup, stock-transfer, settings, migration, Edge Function and build checks also passed.
- Production database, business data, settings and migration history remain untouched. PR #13 remains open, draft and unmerged.


### 2026-12-21 — Dual shop registration and latest integration CI verified

- Reviewed the existing dual registration implementation on `integration/subscription-licensing-review`. It is already present; do not rebuild or duplicate it.
- The online owner signup remains enabled and provisions shops with `registration_source='online'`. Super Admin manual registration is available in `src/SuperAdminDashboard.jsx` and provisions the owner, group, business, Main Branch, PKR settings, paid subscription, approved offline payment and audit event through a privileged server-side workflow.
- The manual registration UI includes shop name, owner name, email, mobile, address, plan, duration, offline payment details and notes. Owner invitation is a secure one-time setup flow; no permanent password is emailed.
- Migration: `supabase/migrations/20261221170000_dual_shop_registration_and_platform_admin.sql`. It protects registration source from browser tampering, restricts platform-admin RPCs, makes retries idempotent, and audits manual registration and subscription management.
- Regression coverage: `tests/dualShopRegistration.test.js` plus manual/online provisioning, access isolation, payment recording, retry, invitation and subscription-management assertions in `supabase/tests/subscription_review_postgres.test.sql`.
- Activation prerequisites are documented in `docs/dual-shop-registration-activation-checklist.md`: trusted platform-admin designation in immutable Auth app metadata, allowed redirect URL, SMTP/Auth email setup, Resend secrets, and approved deployment/migration steps. The production project currently has no designated platform-admin account according to the last read-only audit. Do not activate the feature in production until the owner explicitly authorizes the setup.
- Fixed a CI TypeScript error in `supabase/functions/admin-shop-management/index.ts`: Supabase `generateLink` calls now use explicit `"recovery"` and `"invite"` discriminants so the SDK's `GenerateLinkParams` union type-checks. Commit: `de16d8e94d77c42f533900c41ec60fc7ae91a009`.
- For exact head `de16d8e94d77c42f533900c41ec60fc7ae91a009`, the latest 8 GitHub Actions workflow runs completed successfully: application build/tests, migration syntax, subscription PostgreSQL, POS/purchase PostgreSQL, business settings RLS, cloud stock transfer, cloud backup export and Supabase Edge Function type check. The commit check-runs also reported all listed checks successful.
- No PR merge, production migration, Edge Function deployment, Auth metadata change, customer invitation, live Supabase setting change or Pages deployment was performed.
- Next: continue reviewing the migration chain and integration acceptance gaps. Keep PR #13 draft/unmerged; production activation still requires explicit owner approval and the documented platform-owner setup.


### 2026-12-21 — Manual registration retry hash collision hardened (CI pending)

- A deeper review found that manual registration idempotency used a delimiter-joined text string before hashing. Because some fields are user-controlled and can contain the delimiter, two different payment-reference/notes combinations could produce the same joined string and incorrectly replay an earlier registration.
- Updated `supabase/migrations/20261221170000_dual_shop_registration_and_platform_admin.sql` to hash a structured `jsonb_build_array(...)` representation instead. This preserves exact-retry behavior while making field boundaries unambiguous.
- Added a PostgreSQL regression case in `supabase/tests/subscription_review_postgres.test.sql` that submits a changed payment reference containing the delimiter and expects the changed payload to be rejected.
- Commits: migration fix `3971c4987032768e4107a3c664a5384868f9767c`; regression test `d55c12a9b57d712bf2ea3d50e8719681ff085930` (current branch head).
- All 8 PR workflows and associated push-triggered PostgreSQL jobs have been queued for the current head. Do not mark the change verified until they finish successfully.
- No production migration, live Supabase data/settings, Auth metadata, customer invitation, PR merge or deployment was performed. PR #13 remains open/draft/unmerged.

### 2026-12-21 — Manual registration idempotency hardening fully verified

- Completed the structured-payload hashing fix for Super Admin manual shop registration. The idempotency fingerprint now hashes a JSONB array rather than delimiter-joined user-controlled strings, preventing field-boundary collisions while preserving exact retry behavior.
- Added a PostgreSQL regression test that reproduces the old delimiter collision and confirms a changed registration payload is rejected rather than treated as a replay.
- Code/test commit: `d55c12a9b57d712bf2ea3d50e8719681ff085930`; latest branch head at verification: `7bb702534788cfbe17f76da75c5a33e7c1926aed`.
- Verified **all 8 integration PR workflows passed on latest branch head `7bb7025`**: application build/tests, migration syntax, subscription onboarding/review PostgreSQL, POS/purchase PostgreSQL, business settings RLS, cloud stock transfers, cloud backup export, and Supabase Edge Function type checks. The subscription and POS push-triggered jobs also passed. The hash-fix commit's full check-runs all completed successfully.
- PR #13 remains open, draft and unmerged. No production migration, Edge Function deployment, Auth metadata change, customer invitation, production data/settings change, or Pages deployment was performed.
- Next development focus: continue end-to-end integration review and close remaining production-readiness gaps. Production activation still requires explicit owner-only approval for trusted platform-admin designation and external email/payment configuration.

### 2026-12-21 — Super Admin subscription-action retry hash hardened (CI running)

- Continued the security review after the manual registration hash fix and found the same delimiter-boundary weakness in `platform_admin_manage_shop_subscription` retry fingerprints.
- Replaced the delimiter-joined hash input with a structured JSONB array containing the business, normalized action, plan, duration, device limit, amount, payment method, reference and note.
- Added a PostgreSQL regression case that reuses a renewal request ID with a different payment-reference/note boundary that collided under the old `concat_ws('|', ...)` serialization. The changed request must now be rejected as different details.
- Migration commit: `6f636e6c44cddd4eb1187c619d79ad36f22f6506`; regression test and latest branch head: `4a3073df27fc742a194c5a59c41a5e47d8c337f6`.
- GitHub PR #13 remains open/draft/unmerged. CI for the new commit was queued at checkpoint time; do not mark verified until all checks complete.
- No production migration, Edge Function deployment, Auth metadata change, customer invitation, production data/settings change, PR merge or Pages deployment was performed.

### 2026-12-21 — Subscription-action retry hash CI verification passed

- The Super Admin subscription/payment action idempotency hash hardening and delimiter-collision regression test passed the complete PR check suite on commit `cb33cb15f07c5b84eafd8ebabd462d84553508c2`.
- All 11 distinct required PR checks completed successfully: application build, migration syntax, subscription PostgreSQL, POS/transaction PostgreSQL, cash-register PostgreSQL, sales/returns/exchanges PostgreSQL, supplier-payment backup PostgreSQL, cloud backup export, cloud stock transfers, business settings RLS, and Supabase Edge Function type check. Duplicate push-triggered checks also completed successfully.
- Latest integration branch head: `cb33cb15f07c5b84eafd8ebabd462d84553508c2`. PR #13 remains open, draft and unmerged.
- No production migration, Edge Function deployment, Auth metadata change, customer invitation, production data/settings change, PR merge or Pages deployment was performed.

### 2026-12-21 — Super Admin audit evidence made append-only (CI pending)

- Security review found that `platform_admin_audit_logs` was described as append-only but the migration granted the service role all table privileges, including UPDATE, DELETE and TRUNCATE.
- Tightened the migration to grant the service role only SELECT and INSERT on the audit table. Public, anon and authenticated roles remain fully revoked. The service role can still read audit entries for idempotent retries and append new audit events, but cannot rewrite or erase the records through its API role.
- Added PostgreSQL privilege regression assertions for SELECT/INSERT availability and UPDATE/DELETE/TRUNCATE denial.
- Migration commit: `902a67d74a27edffab20783db8b64d2d3616a769`; test and current branch head: `8cbb3049010bec8e52a9ac969cb1dadecb653b17`.
- CI had not started reporting check-runs at this checkpoint; verification is pending. PR #13 remains open/draft/unmerged. No production migration or deployment was performed.

### 2026-12-21 — Super Admin audit append-only controls and UI polish (CI pending)

- Restricted `service_role` access to `platform_admin_audit_logs` to SELECT and INSERT only; UPDATE, DELETE and TRUNCATE are revoked. Added disposable PostgreSQL assertions to prevent audit evidence from being modified or erased through the service role.
- Improved Super Admin shop-list card grid sizing so the four-column summary can shrink on narrow mobile viewports without forcing a 90px minimum on every metadata column.
- Corrected a missing closing paragraph tag in the online subscription activation email HTML.
- Audit migration commit: `902a67d74a27edffab20783db8b64d2d3616a769`; privilege test commit: `8cbb3049010bec8e52a9ac969cb1dadecb653b17`; responsive UI commit: `201f943227a631be4980185ea5606d3e9a3e67aa`; email markup commit: `0442fccf171a7e0f93fc53dd4927c371a71d7e69`.
- Latest CI is running on the updated integration branch. Keep PR #13 open/draft/unmerged and do not deploy or apply the migration to production before the required owner approval.

### 2026-12-21 — Platform-only Super Admin login and session restoration added (CI pending)

- Found an architectural gap: trusted platform administrators were still required to have a tenant business membership and device activation to sign in. That would prevent a dedicated platform-owner account from operating Super Admin independently of any customer shop.
- Updated session creation and restoration so an Auth account with immutable `app_metadata.platform_admin=true` can use a platform-only session when it has no tenant membership. Such a session does not consume a customer shop's device license, is persisted and revalidated after refresh, and routes directly to the Super Admin Dashboard. Ordinary users still require an authorized business membership and the existing device controls.
- Added regression assertions covering platform-only sign-in, session restore and Super Admin routing.
- Code commits: session creation `e93a0a63c4bd9edf3ad8d3dc5ae550c16d45185b`; dashboard routing `f074b5dfcf3fe9279b5af1d43ca11c248d045792`; test `f6044991af989995a7f4b0fc5056b931b08b00af`; restore-session fix `55b8988e9926c34571aacb46ada39c7160c9c4da`; restore test `7b85abd835175ece63499f9f37ec85f82005d4b0`.
- This is code-only and does not designate or modify any live Auth account. CI for the updated branch is pending. PR #13 remains open/draft/unmerged.


### 2026-12-22 — Platform-only Super Admin regression test fixed and CI passed

- Followed up on the platform-only Super Admin session regression assertions. The first assertion edit exposed a literal escaped-newline syntax error in `tests/dualShopRegistration.test.js`; corrected it so the test file parses normally and asserts the current trusted `isPlatformAdmin` session variable.
- Fix commit: `cbadda22765aef847cd070418a5291f792c8bceb` on `integration/subscription-licensing-review`.
- All 8 PR workflow runs for this exact commit completed successfully: application build; POS/transaction PostgreSQL (sales/returns/exchanges, transaction, cash-register jobs); migration syntax; cloud backup export (including supplier-payment backup PostgreSQL); subscription onboarding/review PostgreSQL; cloud stock transfers; business settings PostgreSQL RLS; and Supabase Edge Function type check. No failed jobs remained.
- PR #13 remains open, draft and unmerged. This was code/test-only work; no production migration, Edge Function deployment, Auth metadata change, customer invitation, production data/settings change, or Pages deployment was performed.
- Next: continue code-level end-to-end review and verify the current branch state. Production activation still requires explicit owner-only approval for trusted platform-admin designation and external email/payment configuration.


### 2026-12-22 — Integration branch CI fully green and Super Admin security review

- Verified the latest branch-head commit `d718c536a1feafdf63f4890cd180282f33c7417b`: all 8 PR workflow runs completed successfully, including application build, migration syntax plus PostgreSQL staff-permission integration, cloud backup export/supplier-payment PostgreSQL, subscription onboarding and registration PostgreSQL, cloud stock transfers, business-settings RLS PostgreSQL, Edge Function type checks, and POS/purchase PostgreSQL integration.
- Reviewed the dual-registration Edge Function authorization path: it validates the caller with Supabase Auth, requires immutable `app_metadata.platform_admin=true`, keeps the service-role key server-side, checks allowed origins, and performs privileged provisioning through service-role-only RPCs. Reviewed the platform-only session path: platform admins without tenant membership do not consume shop device slots; cached offline sessions do not expose Super Admin UI or call tenant entitlement/branch loaders.
- Rechecked registration and subscription idempotency payload hashes (structured JSONB arrays) and append-only audit-log privileges. No additional code changes were required by this review.
- PR #13 remains open, draft, and unmerged. No live Supabase migration, Edge Function deployment, Auth metadata update, owner invitation, production data/settings change, or Pages deployment was performed.
- Remaining owner-only production activation prerequisites are recorded in `docs/dual-shop-registration-activation-checklist.md`: designate the trusted platform-admin Auth account, configure redirect URLs and mail delivery/secrets/templates, then explicitly approve deployment of the required Edge Functions and migrations.


### 2026-12-22 — Super Admin retry identity fixed and CI verified

- End-to-end review found that the Super Admin manual-registration retry key was scoped only to owner email, and subscription/shop action retry keys were scoped only to business and operation. If an owner corrected form details after a failed attempt, the browser could reuse an idempotency request ID for a different payload and the server would correctly reject it as a mismatch.
- Updated `src/SuperAdminDashboard.jsx` so manual-registration retries are scoped to the full submitted form and shop-management retries to the full action payload. A deterministic 128-bit local fingerprint is used as the storage-key suffix; raw owner, payment or shop form values are not copied into browser storage keys. Exact same-payload retries keep the same request ID, while changed payloads get a separate request ID.
- Added regression assertions in `tests/dualShopRegistration.test.js` for both payload-scoped retry paths.
- Implementation commits: UI `16aa37744fddf534cec062427329dcd9f6b07043`, privacy-safe fingerprint `ec64da3a0b710c3aabb554a93ff68d0e03614c14`; regression test final commit / exact verified code head: `0f7aa4fc0db7eae1c17252d062b65afaf5156db3` on `integration/subscription-licensing-review`.
- All 8 PR workflows for exact head `0f7aa4f` completed successfully: application build/tests, migration syntax and staff-permission PostgreSQL, subscription/device/registration PostgreSQL, POS/purchase transaction PostgreSQL, returns/exchanges/store-credit PostgreSQL, cash-register PostgreSQL, cloud stock transfers, cloud backup export and supplier-payment backup PostgreSQL, business-settings RLS, and Supabase Edge Function type check. No failed jobs remained.
- PR #13 remains open, draft and unmerged. This was code/test-only work; no live Supabase migration, Edge Function deployment, Auth metadata update, customer invitation, production data/settings change, PR merge or Pages deployment was performed.
- Continue end-to-end integration acceptance and production-readiness review. Trusted platform-admin designation and external email configuration remain owner-only activation prerequisites; keep legacy recovery import preview-only.


### 2026-12-22 — Offline payment methods expanded and service-role Edge Functions audited

- Closed a manual-registration/renewal feature gap: the payment table already supported JazzCash and Easypaisa, but Super Admin UI, Edge Function validation and the platform-admin SQL RPC validations only allowed Cash, Bank Transfer and Other.
- Added JazzCash and Easypaisa to both Manual Shop Registration and subscription renewal/payment recording. Updated `admin-shop-management` input validation and both manual-registration and subscription-management RPC validations to accept the same five methods: Cash, JazzCash, Easypaisa, Bank Transfer and Other.
- Extended disposable PostgreSQL integration coverage so the manual shop's initial approved payment is recorded as JazzCash and its paid renewal is recorded as an approved Easypaisa payment. Added application regression assertions for both UI fields, Edge Function validation and SQL validations.
- Exact feature/test head: `0bf097441ca5eb66bb25017c70a76d54952227f5` on `integration/subscription-licensing-review`. All 8 PR workflows passed for this exact head: Build, Migration Syntax (including staff-permission PostgreSQL), Subscription/Device/Registration PostgreSQL, POS/Purchase PostgreSQL (transaction, returns/exchanges/store credit, cash register), Cloud Stock Transfers, Cloud Backup Export and supplier-payment backup PostgreSQL, Business Settings RLS, and Supabase Edge Function type check.
- Audited all three Edge Functions in the repository for service-role writes. `invite-branch-staff` verifies the Auth user, active business-device session and business-admin role, then calls the transactional membership-assignment RPC that revalidates the session. `admin-shop-management` and `review-subscription-payment` verify immutable `app_metadata.platform_admin=true` before privileged platform registration, subscription and billing-review operations. No additional Edge Function entrypoints were present. Future service-role operational writes must continue validating the original caller and active device session.
- PR #13 remains open, draft and unmerged. No live Supabase migration, Edge Function deployment, Auth metadata update, customer invitation, production data/settings change, merge or Pages deployment was performed.
- Continue integration acceptance and production-readiness review. Trusted platform-admin designation and external email configuration remain owner-only activation prerequisites; keep legacy recovery import preview-only.


### 2026-12-22 — Cash register retry keys survive page reloads

- End-to-end review found that Cash Register cash-in/cash-out requests and opening-balance entries kept idempotency keys only in React refs. If the server committed a transaction but the response was lost and the page reloaded, the retry key disappeared; resubmitting the same form could create a duplicate ledger movement.
- Added `src/idempotencyUtils.js` to persist only a 128-bit opaque fingerprint-derived storage key and UUID in browser local storage. The submitted reason, notes, amount and payment reference are never written to storage. Records expire after 24 hours and are scoped by operation, business, user, branch and full payload.
- Updated `src/CashRegister.jsx` to reuse the stored idempotency key for the same cash request/opening balance after reload, and clear it only after the server confirms success. Changed payloads use distinct keys.
- Added `tests/idempotencyUtils.test.js` for reload reuse, operation-scope isolation, success cleanup and expiry.
- Changes are on `integration/subscription-licensing-review`; no SQL migration or production data/settings changes were made. CI verification is pending.


### 2026-12-22 — Cash Register retry durability and staff permission migration ordering fixed

- End-to-end Cash Register review found that cash-in/cash-out requests and opening balances kept retry UUIDs only in React refs. If PostgreSQL committed a request but the network response was lost and the page reloaded, the key was lost and a second submit could create a duplicate.
- Added `src/idempotencyUtils.js` and `tests/idempotencyUtils.test.js`. The browser stores only an opaque 128-bit payload fingerprint-derived storage key and the UUID, not the amount, reason, notes or reference. Keys are scoped by operation, business, user, branch and complete payload. They remain until the server confirms success (no local expiry that could outlive the database's unique idempotency record), and are cleared only after confirmed success.
- Updated `src/CashRegister.jsx` to reuse the same cash request/opening-balance key after reload. Changed form payloads receive a different key.
- A migration-order audit found that `20261221080000_staff_module_permissions.sql` rewrote the earlier cash request RPC to enforce `cash_register.request_cash_in` / `cash_register.request_cash_out`, but the later `20261221130000_cash_request_idempotency_and_review_replay.sql` recreated the function with the old generic `create` check. Added `20261221135000_cash_request_staff_permission_guard.sql` to restore action-specific checks after the idempotency migration.
- Updated the Cash Register PostgreSQL fixture/test and `.github/workflows/transaction-postgres-check.yml` to apply the new migration in final order and prove that a staff user with cash-in permission can submit cash-in but cannot submit cash-out without the matching grant.
- Important commits: persistent retry helper `7d129042e20658bb1aded4011fb3e69504ed95be`; retry tests `aca032c1a9de3c2885cc05292a9693d8d76a1166`; permission migration `62b68a0d63f4050922f21b998391ed444fe20786`; Cash Register test fixture `0357580d3e1c32e869a67c7833786048b1d8e75f`; final PostgreSQL test correction `f27655fd719f08a36583361eb1f2a9d71e0a04ca`; final Cash Register component import/scope fix and exact verified application head `7e978ea2efa2bf1c442152a2f89330f9137e0a1b`.
- GitHub Actions for exact application head `7e978ea2efa2bf1c442152a2f89330f9137e0a1b`: all 8 distinct required workflows completed successfully — Build (including all 265+ Node tests and production build artifact verification), Migration Syntax/PostgreSQL, POS/Purchase PostgreSQL (including cash-register, returns/exchanges and transaction jobs), Cloud Stock Transfers, Subscription/Device/Registration PostgreSQL, Cloud Backup Export, Business Settings RLS and Supabase Edge Function Type Check. The Cash Register PostgreSQL job applied the final permission migration and all cash request, approval, ledger, opening balance, daily closing and new staff permission tests passed.
- No production Supabase migration, production data/settings change, Edge Function deployment, PR merge or Pages deployment was performed. PR #13 remains open, draft and unmerged.
- Next: continue end-to-end acceptance/security review of remaining business workflows. Keep the production-only trusted platform-admin designation and email/payment configuration as owner-approved release prerequisites.


### 2026-12-22 — Delegated Cash Register day closing permission restored

- A broader post-staff-permissions migration-order audit found that `20261221160000_cash_closing_idempotency_replay.sql` recreated `close_cash_register_day` after the staff permission migration and restored an admin-only guard plus generic branch-view check. This contradicted the explicit `cash_register.close_day` permission in the canonical staff permission catalogue.
- Added `supabase/migrations/20261221165000_cash_closing_staff_permission_guard.sql` after the idempotency migration. It removes the redundant business-admin-only guard and requires the explicit branch-scoped `cash_register.close_day` permission; business admins continue to pass through the normal admin branch-access rule.
- Updated `src/CashRegister.jsx`: daily closing UI and submit handler now honor `canCloseDay = isAdmin || hasModulePermission(..., "cash_register", "close_day")`. Cash approval/rejection and opening balance remain admin-only.
- Expanded the cash-register PostgreSQL fixture and integration test: a staff member with `close_day` can close the register, while a staff member without it is rejected. Updated frontend permission regression assertions.
- Final code/test head: `027483abcca4b910b16c6eb805f9f1fbbe7fbe61` on `integration/subscription-licensing-review`.
- GitHub Actions for exact head `027483abcca4b910b16c6eb805f9f1fbbe7fbe61`: all 8 distinct required workflows succeeded — app build (including 267 Node tests and production output verification), migration syntax/PostgreSQL, POS/Purchase PostgreSQL (including the final cash-register migration chain and delegated close-day authorization), cloud stock transfers, subscription/device/registration PostgreSQL, cloud backup export, business settings RLS and Supabase Edge Function type check.
- A read-through of all later migrations after `20261221080000_staff_module_permissions.sql` found the cash-request override and daily-closing override; both now have explicit post-idempotency permission-restoration migrations and end-to-end PostgreSQL coverage. Other later RPC changes retained their module checks or are intentionally admin-only.
- No production migration, production data/settings change, Edge Function deployment, PR merge or Pages deployment was performed. PR #13 remains open, draft and unmerged.
- Next: continue reviewing remaining app workflows and release prerequisites; do not apply the new migrations to live Supabase until owner approval.


### 2026-12-22 — Business transaction retry protection extended; voucher timezone aligned

- Extended the persistent, payload-scoped idempotency helper across all major client transaction flows: POS sales, purchases, supplier payments, expenses, customer profiles, invoice payments, store-credit issue/redemption, sales returns, exchanges and manual refund payout confirmation.
- Each flow scopes its retry key by operation, business, user and branch, fingerprints the complete request payload, stores only the opaque fingerprint-derived storage key and UUID in local storage, reuses the UUID after reload, and clears it only after the server-confirmed operation and required refresh complete. Raw customer, supplier, payment, amount, reason and note values are not stored in browser storage.
- Added component integration regression tests for POS, purchase/supplier payment, expense, customer, and return/exchange/refund flows, alongside the shared idempotency helper tests.
- Aligned `src/voucherValidationUtils.js` to calculate the business date in `Asia/Karachi`, matching the authoritative server-side voucher expiry check in `20261221140000_harden_voucher_integrity.sql`. Added tests across the Pakistan midnight boundary so browser timezone settings cannot change voucher eligibility.
- Exact code/test head: `5d2851a0781ceae98752e25eb3b6543021ac0326` on `integration/subscription-licensing-review`.
- GitHub Actions for exact head `5d2851a0781ceae98752e25eb3b6543021ac0326`: all 8 distinct required workflows succeeded — application build, migration syntax/PostgreSQL, POS/Purchase/Returns/Exchanges/Cash Register PostgreSQL, cloud stock transfers, subscription/device/registration PostgreSQL, cloud backup export, business settings RLS and Supabase Edge Function type check. Application tests and production build output verification passed.
- Subscription entitlement audit confirmed new online registrations receive the 14-day trial, manual registration creates the paid subscription, billing/recovery tables remain available after expiry, and the operational write guard covers the core business tables. Stock transfer writes remain blocked by guarded product/stock movement updates even though the transfer request table is RPC-only.
- No production Supabase migration, production data/settings change, Edge Function deployment, PR merge or Pages deployment was performed. PR #13 remains open, draft and unmerged.
- Next: continue remaining production-readiness and authorization review; production-only platform-admin designation, Auth redirects/email delivery configuration and approved Edge Function deployment remain owner-controlled release prerequisites.


### 2026-12-22 — Pakistan business date applied to accounting form defaults

- Exported the shared `getPakistanBusinessDateKey()` helper from `src/voucherValidationUtils.js` while retaining the existing `getLocalDateKey()` alias for current voucher consumers.
- Updated `src/Expenses.jsx` so expense date defaults and post-save reset use the Pakistan business date, not UTC's date.
- Updated `src/Purchases.jsx` so purchase date and supplier-payment date defaults and resets use the same `Asia/Karachi` business date.
- Added `tests/pakistanBusinessDateUsage.test.js` and expanded `tests/voucherValidationUtils.test.js` to verify the UTC-to-Pakistan midnight boundary and accounting form usage.
- Exact code/test head: `c4a89d705e7c03e658969d20453e717be5ba80be` on `integration/subscription-licensing-review`.
- GitHub Actions for exact head `c4a89d705e7c03e658969d20453e717be5ba80be`: all 8 distinct required workflows succeeded — application build, migration syntax/PostgreSQL, POS/Purchase/Returns/Exchanges/Cash Register PostgreSQL, cloud stock transfers, subscription/device/registration PostgreSQL, cloud backup export, business settings RLS and Supabase Edge Function type check.
- No production Supabase migration, production data/settings change, Edge Function deployment, PR merge or Pages deployment was performed. PR #13 remains open, draft and unmerged.


### 2026-12-22 — WhatsApp business report sharing implemented

- Added a real `Share WhatsApp Report` action to `src/Reports.jsx`. It uses the selected report period and asks for the owner's WhatsApp number, validates Pakistan/international number formats through the existing shared normalizer, and opens the WhatsApp send composer with a prefilled report.
- The message includes the cloud business name, generated timestamp in `Asia/Karachi`, sales, receipts, customer outstanding, returns/refunds, gross and net profit, operating expenses, purchases, supplier payments, order/item counts, and expense/purchase/return counts.
- Added inventory data to the report load and included out-of-stock and below-minimum product counts plus up to eight product-level alerts. The stock snapshot uses the same `minimum_stock` threshold as the Inventory screen.
- The report includes authoritative cash-ledger totals only when the cloud ledger successfully loads; otherwise it explicitly says the ledger is unavailable rather than fabricating zero values.
- Added unit tests in `tests/reportWhatsAppUtils.test.js` for financial summaries, missing ledger data, and inventory alert counts; added `tests/reportWhatsAppIntegration.test.js` for the Reports screen wiring.
- Exact implementation/test head: `f8a813929cdf9debc7c38209a9e7272a2bd624af` on `integration/subscription-licensing-review`.
- GitHub Actions for exact code/test head: all 8 distinct required workflows succeeded — application build (including application tests and production build verification), migration syntax/PostgreSQL, POS/Purchase/Returns/Exchanges/Cash Register PostgreSQL, cloud stock transfers, subscription/device/registration PostgreSQL, cloud backup export, business settings RLS and Supabase Edge Function type check.
- This is owner-initiated WhatsApp sharing, not unattended scheduled delivery. Automatic daily sending still needs an approved WhatsApp Business Cloud API sender, owner recipient configuration and scheduled server-side delivery; no external credentials or production messaging settings were changed.
- No production migration, production data/settings change, Edge Function deployment, PR merge or Pages deployment was performed. PR #13 remains open, draft and unmerged.


### 2026-12-22 — Legacy customer duplicate-phone detection hardened
- Improved the local-only legacy archive quality analyzer to normalize phone digits before comparing customer records. Pakistan local formats such as `0300-1234567` and `+92 300 1234567` are treated as the same number.
- Duplicate normalized customer phones are now blocking findings because the current cloud customer-profile workflow prevents duplicate phone profiles in a branch; this avoids presenting an archive as ready when its customer rows would conflict.
- Blank phone values are ignored; missing phone numbers remain allowed and are not guessed.
- Added regression tests for differently formatted duplicate numbers and blank phone fields.
- Files: `src/legacyRecoveryAnalysis.js`, `tests/legacyRecoveryAnalysis.test.js`.
- Verification: pushed to the integration branch; GitHub Actions for the resulting commit must be checked before calling the change verified.
- Production impact: none. No live Supabase SQL, business records, deployment or merge was performed.
- Next: continue safe archive import design only after a real owner archive is available for schema reconciliation; otherwise continue the remaining storage isolation and end-to-end acceptance work.


### 2026-12-22 — Daily WhatsApp report backend foundation added (not activated)
- Added business-admin-controlled report settings with recipient phone, daily send time and fixed `Asia/Karachi` timezone. Settings RLS is scoped to the matching business admin; delivery history is read-only to that admin and all delivery writes are service-role-only.
- Added a service-role-only atomic claim RPC and a unique business/date delivery record. The claim supports bounded retries and prevents duplicate sends when scheduler invocations overlap.
- Added a server-side Edge Function that reads each enabled business's cloud sales, customer dues, gross profit, expenses, purchases, supplier payments, returns, inventory alerts and cash ledger; it sends a one-variable approved WhatsApp template and records provider message IDs/status. Service-role and Meta tokens are never stored in frontend code or SQL.
- Added pure utility tests for Pakistan local-time scheduling, report contents, unavailable cash ledger handling and Meta template payload validation.
- This backend is intentionally not active yet: the current project has Vault and `pg_cron` available as extension options, but `pg_cron` is not installed and `pg_net` is not enabled. No extension was installed, no migration applied, no Edge Function deployed, and no WhatsApp message sent.
- Activation still requires an approved Meta WhatsApp Business sender, a template approved for daily report delivery, and owner-provided sender secrets; a later migration will configure the scheduler securely using Vault after the sender is ready.
- Implementation commit: pending CI verification.


### 2026-12-22 — Daily WhatsApp report owner settings UI added
- Added Reports-screen controls for a business admin to save the owner's WhatsApp number, enable/disable daily delivery and choose a send time in Pakistan time.
- Added authenticated Supabase helpers; the browser never handles Meta access tokens or sender credentials. The server-side sender uses an approved WhatsApp template.
- The UI explicitly states that saving a schedule does not activate delivery until platform sender credentials, an approved template and the secure scheduler are configured.
- Draft branch only: migration is not applied to live Supabase, and no Edge Function is deployed or scheduled.


### 2026-12-22 — CI coverage extended for scheduled WhatsApp sender
- Added Deno type-check coverage for `daily-whatsapp-report` to both the application build workflow and the dedicated Edge Function workflow so future changes cannot bypass its type check.
- Tightened the delivery-claim SQL to use an explicit conflict-row alias for portable PostgreSQL `ON CONFLICT DO UPDATE` references.
- CI is running for the feature branch; no production deployment or database change has been made.


### 2026-12-22 — Daily WhatsApp report backend and owner settings verified
- Complete draft feature now includes: business-admin settings UI (recipient, enable/disable, Pakistan send time), authenticated business-scoped Supabase settings helpers, an RLS-protected settings table, service-role-only delivery history and atomic per-business/per-day claim RPC, plus the server-side WhatsApp Cloud API template sender.
- Report aggregates all branches for a business and includes daily sales, ledger receipts (with invoice-received fallback only when ledger is unavailable), customer dues, gross/net profit, expenses, purchases, supplier payments, returns/refunds, active-product stock alerts and cloud cash-ledger movement.
- Retry behavior is bounded to three attempts with a five-minute delay after provider or report errors. The unique business/date key prevents duplicate sends for overlapping scheduler calls.
- Added pure utility tests and Reports-screen/Supabase-helper integration assertions.
- Extended both build and Edge Function CI workflows to run `deno check --no-lock supabase/functions/daily-whatsapp-report/index.ts`.
- Exact implementation/test commit: `32a12fad58ae8151869d9d55a12f6c18ff9c171e` on `integration/subscription-licensing-review`.
- All 8 PR workflows passed on that exact implementation/test commit: application build/tests, migration syntax, Supabase Edge Function type check, business settings RLS, subscription onboarding/review, POS/purchase PostgreSQL integration, cloud stock transfers and cloud backup export.
- Read-only inspection of the connected Supabase project: Vault is installed; `pg_cron` and `pg_net` are available but not installed. No extension was installed and no schedule was created.
- Not active yet: migration remains in the draft PR; Edge Function has not been deployed; Meta sender credentials and approved daily-report template are not configured; no WhatsApp message has been sent.
- No live schema/data/settings change, Edge Function deployment, PR merge or Pages deployment was performed. PR #13 remains open, draft and unmerged.


### 2026-12-22 — Release readiness recheck and production-branch build hotfix

- Rechecked PR #13 head `f0d55c513f4ab4d410111f1301f53e979186a9f0`: all 8 required PR workflows completed successfully (Build, Migration Syntax, Edge Function Type Check, Business Settings RLS, Subscription Onboarding/Review, POS/Purchase PostgreSQL, Cloud Stock Transfer and Cloud Backup Export).
- Read-only Supabase check: project `aislofgcolnmkredddab` is `ACTIVE_HEALTHY`; production migration history currently ends at `20261221065327` (migration 044). The integration branch's newer migrations remain unapplied.
- Read-only extension/function check: Vault is installed; `pg_cron` and `pg_net` are available but not installed. Only `invite-branch-staff` is currently listed as deployed; `daily-whatsapp-report`, `admin-shop-management` and `review-subscription-payment` are not listed as active functions.
- Found a separate production-branch CI issue: main commit `e69d10b023a3feb08c72f546a57c14131b5154a0` has a failing Build workflow because `src/cloudBackup.test.js` imports `getCloudBusinessBackup`, which is implemented only in the integration branch. The same Build run reports 149 tests passed and one module-load failure; app build step was skipped. A separate Deploy workflow on that main commit reported success, but that does not make the failed build acceptable.
- Created hotfix PR #14, `hotfix/remove-orphan-cloud-backup-test`, deleting only the orphaned test from main. The full cloud-backup feature and test remain together in PR #13. PR #14 is open and unmerged; its workflow checks have not yet appeared in the Actions response.
- Added `docs/daily-whatsapp-report-activation-checklist.md` covering approved Meta template, secure secrets, Vault, scheduler, one-recipient test and rollback. No secrets or credentials were added.
- No production database, Auth metadata, Edge Function, extension, scheduler, business data, PR merge or deployment was changed.
- Release gate: do not merge PR #13 or apply its migrations until the owner explicitly approves production activation and the platform Super Admin, Auth redirect/SMTP and payment verification controls are ready. Do not tell shops that subscriptions/manual registration or automatic WhatsApp delivery are live yet.


### 2026-12-22 — Shop pilot acceptance plan added

- Added `docs/shop-pilot-acceptance-checklist.md` with practical owner-led checks for login and tenant isolation, branch access, inventory, purchases, POS change calculation, partial payments, idempotent retries, returns/exchanges, expenses, cash approvals, day closing, reports, stock transfers, backups and release prerequisites.
- The checklist explicitly requires a dedicated test shop/test records and forbids starting real sales until the exact deployed release commit has passed smoke tests.
- No live shop transaction, production database change, deployment or PR merge was performed.


### 2026-12-24 — Super Admin payment verification safeguard

- Reviewed the manual shop-registration, offline cash collection, invitation and subscription-management workflow in PR #13. Confirmed the privileged database RPCs are service-role-only and independently verify the caller's immutable `raw_app_meta_data.platform_admin` claim; manual registration creates a pending password-setup invitation rather than sending a permanent password.
- Found a dashboard gap in online payment review: the approval UI had been forwarding the customer's submitted amount as the supposedly independently verified amount. This did not meet the trusted-review requirement.
- Updated `src/SuperAdminDashboard.jsx` so approval now requires the Super Admin to enter the actual amount independently checked against the JazzCash/Easypaisa/bank record. Cancellation or blank/invalid input leaves the payment pending; the server still enforces an exact match against the submitted amount before activation.
- Added `parseVerifiedPaymentAmount` validation and tests for valid, blank, zero, negative, malformed and out-of-range values.
- Implementation commits on `integration/subscription-licensing-review`: `e1c448dcd78fefd27772d6fd08d4e6eb6e48953a`, `f230008b946294270faf8d8c722bd727939fb0b7`, `1526e3e5c86133ddfea1545995731de7bc77efe7`.
- Verification on final code commit `1526e3e5c86133ddfea1545995731de7bc77efe7`: Build + app tests run `51542661742` passed; POS/Purchase PostgreSQL integration run `51542661749` passed; Subscription Onboarding/Review PostgreSQL run `51542661819` passed.
- This is integration-branch work only. PR #13 remains draft/conflicted against main; no production Supabase migration, Auth metadata change, Edge Function deployment, payment activation, merge or Pages deployment was performed.
- Remaining production gates: deliberate clean integration/rebase strategy, final security review, owner-approved trusted platform-admin designation, Auth redirect/SMTP and Resend setup, and explicit approval before any production migration or function deployment.
