## Latest continuation checkpoint — Super Admin, subscription enforcement and device licensing (2026-12-30)

- PR #266 remains Draft and unmerged. Latest code/documentation head: `ef09a3e3517758c573fd698918b10d26f936358e`; full exact-head CI is running after device-token integration.
- Owner self-registration with email-confirmation-gated 14-day trial, trusted server-issued platform-admin invitation endpoint, invitation throttling, Super Admin shop directory, and manual cash/JazzCash/Easypaisa/bank subscription approval are implemented as draft candidates.
- Database entitlement enforcement blocks expired trial/paid and missing-subscription operational writes. Existing pre-subscription shops are explicitly grandfathered. Existing activated devices remain able to sign in after expiry for renewal/recovery; operational writes remain blocked.
- Device licensing now includes per-business activation slots, owner/admin-only new-slot activation, staff reuse of existing slots, server-derived HMAC device tokens, SHA-256 token hashes, user/business/install binding, database write guards, and device revocation. The Super Admin workspace includes device inventory and revoke controls.
- Browser/PWA IDs identify installations, not physical hardware. Clearing browser storage or using a new browser profile creates a new installation ID; do not describe this as hardware fingerprinting.
- Required release secret: `DEVICE_TOKEN_SECRET` (random, at least 32 characters) must be configured only in Supabase Edge Function secrets. It is not present in the repository or browser bundle.
- New device-token migration: `20261230180000_business_device_session_tokens.sql`, following device-slot migration `20261230170000_business_device_licensing.sql`. The ordered disposable PostgreSQL workflow now covers token acceptance, missing/invalid/wrong-user token rejection, revocation, expiry recovery and refusal to silently reactivate a revoked installation.
- No production migration, Edge Function, Auth metadata, subscription/payment data, secrets, shop/device records or paid services were changed. Do not deploy or apply any candidate migration until full ordered staging validation and explicit owner approval. PR #264/#265 remain separately gated; mobile barcode scanning and offline POS behavior must be preserved.
- Previous exact-head PR #266 baseline `66ce42e080e8dbb917e47ed6cc9d23b9f0e3eeb7` passed 12/12 checks before device-token changes. The newer device work must pass all checks on its own exact head before it can be considered verified.

## Latest continuation checkpoint — Store Credit permissions and POS tax/split tender (2026-12-29)

- **Customer Store Credit / financial visibility:** Draft PR #255 https://github.com/assyed159-lab/al-syed-business-suite/pull/255, exact head `235437a43cfb93b5391873d1a94768c7f6c35cb7`, current-main base `8be18b7999e6ac8000ee0bc338cc1d887851b7f4`, GitHub mergeable=true. All 11/11 exact-head workflows passed: app Build #2301; Customer Store Credit PostgreSQL #161; Customer Financial Visibility Deno #114; Business Settings RLS #1025; Branch Financial Read RLS #585; Inventory Permissions #646; Support Tickets RLS #591; Offline POS Reconciliation #317; Cloud Stock Transfers #1087; Cloud Backup #1049; Voucher Pakistan Expiry #436. Separate default-deny grants: `customers.view_financials`, `customers.issue_store_credit`, `customers.redeem_store_credit`. No production migration or customer ledger/balance change applied.
- **POS tax, split tender, returns/exchanges:** Draft PR #256 https://github.com/assyed159-lab/al-syed-business-suite/pull/256, branch `feature/pos-tax-split-tender-current-main-20261229`, exact tested head `e68e0e60c91bda69edfcf6305015adaf78cb01de`, current-main base `8be18b7999e6ac8000ee0bc338cc1d887851b7f4`, zero commits behind and GitHub mergeable=true. All 11 distinct exact-head workflows passed: app Build #2306; POS tax/split-tender Node #209; POS tax/split-tender PostgreSQL migration/behavior #175; Business Settings RLS #1030; Branch Financial Read RLS #590; Inventory Permissions #651; Support Tickets RLS #596; Offline POS Reconciliation #322; Cloud Stock Transfers #1092; Cloud Backup #1054; Voucher Pakistan Expiry #441. The disposable PostgreSQL suite applies both tax foundation and tax-aware return/exchange migrations, verifies RPC rewrites, then exercises checkout, returns and exchanges.
- CI caught and fixed strict tender input validation (non-finite, negative and oversized totals/allocations/cash) and migration compatibility with the current-main customer phone/address columns and sales-discount permission guard. Final exact-head POS regression, build, and PostgreSQL integration all passed.
- PR #256 remains Draft: tax/split tender affects financial totals, cash ledger, stock, returns/exchanges and SECURITY DEFINER RPCs. Before rollout, reconcile migration effects with exact live Supabase schema/history, run isolated staging acceptance and obtain explicit owner approval. No production database migration, function, RLS, settings, stock, sales, payment, customer-credit, Auth or subscription data changed. No paid resource created. Tax remains disabled by default. Offline checkout remains disabled.
- Old stale POS PR #238 is superseded by current-main PR #256 and closed. Shop-ready declaration remains pending.

## Latest continuation checkpoint — Customer financial visibility & Store Credit permissions (2026-12-29)

- Created clean current-main Draft PR #255: https://github.com/assyed159-lab/al-syed-business-suite/pull/255. Branch `feature/customer-store-credit-permissions-latest-main-20261229`; exact head `1ba0af3af251aae38d02f7bb60d125464711943`; base `5377718c92332eb85d02abdcd8e2aa26aa7b7e99`. GitHub confirms 16 commits ahead, 0 behind, mergeable=true. The stale predecessor PR #243 is superseded; no production rollout.
- PR #255 ports only the Customer Store Credit / customer financial permission changes onto latest main and intentionally excludes unrelated offline POS edits and stale checkpoint text. Staff grants are independently default-deny: `customers.view_financials`, `customers.issue_store_credit`, and `customers.redeem_store_credit`. Customer screen avoids loading financial data without view permission; issue-only staff can issue credit without reading balances/history; redemption requires view + redeem. Backup/profile reads select only non-sensitive customer columns.
- **11/11 exact-head workflows passed**: application Build #2296, Customer Store Credit PostgreSQL #157, Customer Financial Visibility Deno #110, Business Settings RLS #1023, Cloud Backup #1047, Cloud Stock Transfers #1085, Voucher Pakistan Expiry #434, Inventory Permissions #644, Support Tickets RLS #589, Offline POS Reconciliation #315, and Branch Financial Read RLS #583. Earlier source branch tests are not being substituted for this exact-head verification.
- Migration files add separate Store Credit RPC guards and Customer Financial Visibility RLS/column grants. They remain Draft and un-applied. Before rollout, compare every dynamic function-definition replacement and the customer column grants against the exact live schema, validate the ordered migration chain in a disposable existing-schema baseline, and obtain explicit owner approval. Do not merge/apply merely because CI is green.
- No production Supabase migration, function, RLS policy, column grant, Edge Function, customer balance/ledger, Auth setting, stock, sales, subscription or payment data changed. No paid resource created. Shop-ready declaration remains pending.

## Latest continuation checkpoint — legacy tenant-creation RPC security port (2026-12-29)

- Latest `main` baseline: `27594910dac660adfb8e98372900f0345df14de2`. Created Draft PR #254 directly from this exact baseline: https://github.com/assyed159-lab/al-syed-business-suite/pull/254. Branch `security/revoke-legacy-create-rpc-latest-main-20261229`; exact head `b90e170d42a556a1f7504860509973ec1b816613`. GitHub confirms 5 commits ahead / 0 behind and mergeable=true; remains Draft and unmerged.
- PR #254 carries the reviewed migration, disposable PostgreSQL fixture/integration test, static regression test and dedicated workflow. It revokes client EXECUTE on `public.create_business(text)` and `public.create_business_group(text)` from PUBLIC/anon/authenticated while retaining service_role execution. **10/10 exact-head workflows passed**, including dedicated ACL PostgreSQL run #23, application Build #2277, inventory permission #643, cloud stock transfer #1084, offline POS reconciliation #314, business settings RLS #1022, branch financial RLS #582, support-ticket RLS #588, cloud backup #1046 and Pakistan voucher-expiry #433.
- Superseded the older one-commit-behind Draft PR #253 with PR #254; no production migration or ACL change was applied. PR #254 still requires confirmation that no external legacy clients depend on either RPC, exact live-schema/staging reconciliation and explicit owner approval before production rollout.
- Read-only production catalog confirmed both legacy RPCs are SECURITY DEFINER and currently grant EXECUTE to authenticated. The same audit confirmed Store Credit issue/redeem RPCs still use broad `has_branch_access(...,'create')` rather than separate module-action grants. Production sales/sale_items/sale_payments currently have no tax columns among the expected `taxable_base`, `tax_amount`, `tax_rate`, `tax_label`, `tax_mode` fields; POS tax migration is not deployed. No database write was performed.
- Branch alignment snapshot against current main: PR #238 POS tax/split tender is 78 commits behind and must not be merged as-is; PRs #243 Store Credit and #246 voucher permissions are each 4 commits behind and still require exact-head revalidation. Keep all financial/security migrations Draft until staged and owner-approved.
- The status checkpoint was committed to main as `5fdc6f06509a9e6e9a12a09dc49cd0fd57bd254d`; application Build #2278 and GitHub Pages Deploy #950 both completed successfully. The status-only commit makes PR #254 one documentation commit behind main; its feature files do not overlap the documentation change, but keep it Draft pending security/owner gates.
- No production Supabase migration, ACL/grant/RLS/Auth setting, Edge Function, payment, subscription, stock, ledger, customer or business data changed. No paid resource created. Laptop webcam scanner remains disabled; mobile POS and Inventory scanning remain preserved. Do not declare shop-ready yet.

## Continuation checkpoint — Pages recovery and Customer Store Credit permission fix (2026-12-29)

- Main remains at `7cc96485240b57b71ba9b7b47d1bfe89878c314e`; application Build #2236 passed. Pages Deploy #937 initially failed after artifact upload because the deployment action returned "Found 0 artifact(s)"; build and artifact upload had succeeded. Retried only the failed deploy job (attempt 2), and Deploy #937 completed successfully. The documentation checkpoint is live at https://assyed159-lab.github.io/al-syed-business-suite/.
- Current-main Customer Store Credit PR #243 review found a UI permission mismatch: the database and staff setup keep `issue_store_credit` independent from `view_financials`, but the Customer screen previously required both and loaded credit balances before allowing issue. Updated the draft branch so a staff member with only the explicit issue grant can issue credit without fetching or displaying customer balances/history; financial reads and post-issue refresh remain gated by `view_financials`. Redemption remains gated by financial visibility because it requires invoice due and credit balance context.
- PR #243 code changes are on branch `feature/customer-store-credit-current-main-port-20261228`, latest tested head `b36f757b7691c8c20fc24df7e1ae6c402c6a6766`. Added regression assertions and enabled the full Node/build workflow for this feature branch. **3/3 exact-head workflows passed**: full Node regression suite + Vite/PWA build (Build #2237), disposable PostgreSQL Store Credit + customer financial visibility migrations/RLS/RPC tests (#143), and staff invitation Edge Function Deno type-check (#95).
- PR #243 remains Draft and is 58 commits ahead / 2 behind main, with GitHub reporting mergeable=false. Do not merge or apply its customer RLS/column grants to production. Reconcile its documentation/base conflict and re-run all checks before considering integration.
- No production database/RLS/Auth/Edge Function, customer balance, payment, inventory, subscription or business data changed. No paid service or compute resource was created.

## Continuation checkpoint — verified repository state (2026-12-29)

- Latest verified `main` before this documentation refresh: `cbd52445720fed1e32a2dfddfb9604d1af4d0c38`. Main Build #2227 and GitHub Pages Deploy #936 both completed successfully. The live app remains at https://assyed159-lab.github.io/al-syed-business-suite/.
- Current repository contains 76 ordered Supabase migration files. The documented Supabase setup explicitly states these are incremental migrations, not a clean bootstrap; a full real-schema ordered migration validation and production migration-history reconciliation are still required. Do not apply the migration chain to production as a test.
- Current-main staff voucher permission PR #246: head `d3f840b9549fbf819961f53a9cae0bf8073a1721`; 10/10 PR workflows passed on this exact head. It remains Draft. Its migration changes branch-scoped voucher RLS, staff grants and the canonical POS voucher redemption guard; no production migration/Auth/RLS/data was changed.
- Customer Store Credit + customer financial visibility current-main PR #243: head `a0154ab64471797bbcad994b13330e1c76864fcb`; 11/11 PR workflows passed. It is one documentation commit behind main and GitHub reports mergeable=false; synchronize/reconcile the documentation conflict and rerun checks before considering integration. The separate issue/redeem grants, financial-view RLS and column-level customer data restrictions remain draft only.
- Hamdan Shah current-main PR #244: head `97b12677a26e9f85d21f59d062af88e712ae4218`; 10/10 workflows passed. Owner registration/trial PR #245: head `82d708045a362d72f193602d52ac9a8f56d32660`; 10/10 workflows passed. Both are one documentation commit behind main and not mergeable yet; keep the dependent subscription/licensing stack ordered and draft.
- Subscription/licensing/manual shop PR #248: head `3f97ad7b69ba0c4aaccbb66a475bc20efdd697f6`; 9/9 workflows passed. Offline POS canonical RPC test PR #250: head `02361c1a756071ad255d3f7fc9769db5e93598c1`; 10/10 passed. Tax-enabled offline replay PR #251: head `56c8cb1752c47d9a4fdadf2b651880fa9ffbdf42`; 4/4 passed. Offline checkout remains disabled and unwired.
- Production read-only rollout preflight still has two security blockers: legacy authenticated execution of unmetered `create_business(text)`, and missing separate Customer module authorization in the live Store Credit issue/redeem RPCs. The required subscription/device/payment/manual-shop and POS tax schema is not deployed. Resolve in an isolated zero-cost validation path; do not bypass staging by applying migrations directly to production.
- No production Supabase migration, RLS/Auth setting, Edge Function, payment, subscription, stock, ledger, customer or business data changed. No paid resource or compute branch created.
- Next: reconcile current-main PR documentation/base conflicts; build and execute an ordered migration validation against a disposable schema matching the actual existing Supabase baseline; then continue customer financial permission and POS tax/split-tender integration reviews. Production rollout remains owner-approval gated.

## Continuation checkpoint — subscription/payment security and branch alignment (2026-12-29)

- Verified current `main` at `56000b755678f6d680dd6635227fcb446316f64c`; the main-branch application build (`52285154670`) and GitHub Pages deploy (`52285154756`) both completed successfully.
- PR #234 (owner self-registration / first 14-day trial) remains Draft at head `03564a97a5311d78fb1039813310e45613b6e0ee`; its 10/10 checks passed on that exact head. It is 65 commits behind current main and must be reviewed/rebased against the current application before integration.
- PR #237 (device licensing, subscription payments, additional paid shops and trusted manual-shop administration) remains Draft at head `1b29014d117cc9ee85a984a6a678987f3285fa92`, stacked on PR #234. Its exact-head PostgreSQL integration, client build/Node tests (420/420), and Deno checks all passed (3/3). Comparison against current main reports 119 commits ahead and 65 behind; do not merge the stale stack directly. Rebase/port the owner-onboarding base first, then re-run all integration workflows on the resulting exact head.
- Rechecked the payment review boundary: authenticated clients can submit payment requests but cannot execute the privileged review RPC; the service-role Edge Function verifies the caller's immutable `platform_admin` app metadata, and the database RPC independently checks service-role authorization plus the trusted platform-admin identity. Approval requires the independently verified amount, bounded duration and device limit; duplicate approval is rejected by row locking and pending-state validation.
- Platform-wide payment-reference uniqueness is enforced per payment method using normalized `lower(trim(payment_reference))`; disposable PostgreSQL tests cover cross-shop JazzCash, Easypaisa and bank duplicate rejection, including case/whitespace variants. Same text under a different payment method remains a separate namespace.
- No production Supabase migration, Auth setting, Edge Function, payment approval, subscription, financial record or business data was changed. No paid service, compute branch or provider secret was created. Public signup/payment activation remains gated on real staging, email delivery and security configuration verification plus owner approval.

## Latest pending-feature verification (2026-12-28)

### POS tax, split tender, and tax-aware returns/exchanges — PR #238
- PR: https://github.com/assyed159-lab/al-syed-business-suite/pull/238 — Draft; no production rollout.
- Added an inclusive-tax partial-return PostgreSQL regression covering one-time gross refund, included-tax disclosure, remaining invoice base/tax/balance and net profit.
- Exact tested code head `8c44ba510e9e1c0cc72eefa1dcac8cf86dca983a`: **11/11 workflows passed** (POS tax/split-tender unit tests, PostgreSQL migration + canonical RPC behavior, full build and existing security/stock/backup/offline regressions).
- Latest branch head is docs-only commit `f9d386681992a7d61bc6f81e94ef13344450d8b0`. PR has diverged from latest main and needs a current-main conflict/rebase review; it remains Draft because it changes financial calculations, cash ledgers, inventory and return/exchange accounting. No production migration or transaction changed.

### Paid white-label shop branding — PR #239
- PR: https://github.com/assyed159-lab/al-syed-business-suite/pull/239 — Draft, stacked on PR #237.
- Paid active subscription entitlement controls shop-logo access; free/trial/expired shops keep Al Syed branding. Uploads use a bounded raster decode/re-encode Edge Function, with direct authenticated Storage upload denied and business-folder cleanup scoped.
- Exact tested code head `4ed4d06fb50ec7326bf2e9349fa436d93a410edf`: **4/4 GitHub Actions checks passed** (full client build/Node suite, subscription PostgreSQL/Deno checks and dedicated branding PostgreSQL/RLS/Storage check).
- Documentation-only branch head `63cb70c38e2f9a21a55df55bb8e896207f1e3460`; PR remains Draft and dependent on subscription/licensing PR #237. No production migration, bucket, Edge Function, secret, payment approval or customer data changed.

## Laptop webcam scanner hard-disable — mobile scanning preserved (2026-12-28)

- PR #242: https://github.com/assyed159-lab/al-syed-business-suite/pull/242 — **merged** as `6d8f8a6c0ac96f94c794d5b6c86506d0a5e63ae3`. Strengthens device detection so laptop/desktop browsers do not expose the camera scanner, including touch-enabled Windows laptops and ordinary macOS/Linux desktops. The browser's explicit `userAgentData.mobile` signal takes precedence; iPadOS desktop-style identification remains supported when touch points confirm an iPad.
- Mobile Android/iPhone/iPad POS and Inventory camera scanning paths are unchanged. Laptop USB/Bluetooth barcode scanners and manual barcode entry remain available.
- Exact tested code head `7d48c592cfd2ade7c0fd9bca852bd26c34b52737`: **9/9 GitHub Actions workflows passed**. Full Node suite: **380/380 passed**; Vite production build and both GitHub Pages/root-domain PWA builds passed.
- Main build passed on merge commit `6d8f8a6c0ac96f94c794d5b6c86506d0a5e63ae3`; GitHub Pages deployment run `52283154804` completed successfully. No production database, inventory, Auth, payment, Supabase setting or paid resource changed.

## Device licensing and subscription rollout — current-main stack (2026-12-28)

- PR #237: https://github.com/assyed159-lab/al-syed-business-suite/pull/237 — Draft, stacked on owner onboarding PR #234. Latest head `1b29014d117cc9ee85a984a6a678987f3285fa92`; **3/3 dedicated workflows passed on this exact head**: disposable PostgreSQL subscription/manual-shop integration (`52281522255`), client build + Node tests (`52281522228`, **420/420 tests passed**), and Deno checks for subscription review + staff invitation (`52281522288`). Fixed owner email validation for manual cash-shop registration. Staff and manual owner invitation rollback now verify Auth deletion; unconfirmed revocation warns against retry and requires reconciliation. Manual shop list distinguishes truly active licenses from expired/missing expiry and shows registration date. Subscription payment references are globally unique per payment method across all shops, case-insensitive and whitespace-normalized; PostgreSQL tests verify cross-shop duplicate rejection for JazzCash, Easypaisa and bank references, while allowing identical reference text under a different payment method. No production Auth, Edge Function, subscription, payment, RLS or business data changed.
- Includes device activation on login/session restore/business switch, owner device management, restricted subscription recovery, JazzCash/Easypaisa/bank payment requests, trusted platform-admin approval, paid period/device limits, owner-only additional shop creation without a second trial, retry-safe shop creation, and revocation of legacy unmetered `create_business(text)`.
- Additional-shop authorization is deliberately limited to the existing group owner. The live `business_group_members` schema uses `owner/manager` roles, but managers are not currently business-level admins in the production RLS helpers; do not grant them new-shop authority until the group-manager access model is explicitly redesigned and tested.
- Read-only Supabase inspection of project `aislofgcolnmkredddab` confirms the live migration history does **not** include subscription/device/manual-shop migrations `202612270001–007`; no production Auth setting, migration, Edge Function, payment, subscription or business record was changed. The live legacy `create_business(text)` RPC is still present until the gated migration is authorized.
- Supabase Advisor currently flags leaked-password protection as disabled. Public owner signup must remain off until this Auth setting and actual email-confirmation delivery are verified in staging. Existing security-advisor warnings also require review before production rollout.
- Old stacked PRs #201 and #202 were closed as superseded by #237. PR #237 remains Draft; no payment instructions/prices are configured and no funds should be transferred until official account details are published.
- No paid Supabase branch, paid provider secret, third-party AI call, or paid resource created.

## Current-main feature checkpoints — 2026-12-28

- PR #234 Owner self-registration / one-time 14-day first-shop trial: https://github.com/assyed159-lab/al-syed-business-suite/pull/234. Head `03564a97a5311d78fb1039813310e45613b6e0ee`; **10/10 workflows passed**, including Owner Registration PostgreSQL run #14 (`52252543330`) and application Build #2076 (`52252543103`). PR remains Draft: live Supabase Auth/email confirmation and production migration are not enabled.
- PR #235 Hamdan Shah multi-business authorization and paid-AI safeguards: https://github.com/assyed159-lab/al-syed-business-suite/pull/235. Head `8ebc7ef5e16f1fef1ce3e64b8d5a928fdd1977a6`; **10/10 workflows passed**, including Business Agent Deno Check #9 (`52252924342`) and application Build #2077 (`52252924295`). PR remains Draft; no Edge Function deployed, paid secret configured or AI provider call made.
- PR #236 Customer Store Credit separate issue/redeem permissions: https://github.com/assyed159-lab/al-syed-business-suite/pull/236. Current-main port head `ec3abf1c5fbf6e29c42e5e08d36ad2caae9dec24`; **12/12 check runs passed on this exact head**, including dedicated Customer Store Credit PostgreSQL integration and all application/security regression workflows. PR is mergeable but remains Draft pending isolated staging and explicit owner authorization for the financial permission migration; no production credit or permission data changed.
- Stale duplicates #198, #200, #214 and #215 were closed as superseded by current-main ports #236, #234, #235 and #236 respectively. No stale branch was merged or deployed.
- Next dependency: port and verify device licensing / secure subscription payments on top of the owner-onboarding branch; preserve the dependency chain and do not activate live payments or production entitlement migrations.
- No production migration, Auth setting, Edge Function, account, customer credit, payment, subscription or financial record changed. No paid Supabase branch, AI provider or other paid resource created.

## Current-main verification — Owner onboarding and Hamdan Shah (2026-12-28)

- PR #234 Owner self-registration / 14-day trial was rebased onto latest main as `03564a97a5311d78fb1039813310e45613b6e0ee`. All **10/10 workflows passed** on that rebased head, including Owner Registration PostgreSQL run #14 (`52252543330`) and application Build #2076 (`52252543103`). The PR remains Draft pending real Supabase staging and email-delivery verification; production Auth/migration/signup activation remains untouched.
- PR #235 Hamdan Shah multi-business access and paid-AI safeguards opened on current main: https://github.com/assyed159-lab/al-syed-business-suite/pull/235; head `8ebc7ef5e16f1fef1ce3e64b8d5a928fdd1977a6`. Current-head CI is pending, including Deno type-check and paid-AI opt-in tests. No AI provider calls, paid secrets, Edge Function deployment or billing changes were made.
- PR #215 Store Credit permission tests remain green on head `78155fc77b6440cdf3cc3e98bed5a175e0bee6d8` (10/10 workflows), but that older PR branch is 48 commits behind main and overlaps mainline Customers UI changes. It must be ported/rebased before integration; do not merge the stale branch.
- No paid Supabase branch, paid service, production migration, Auth change, customer credit, payment, subscription, or financial record was changed.

## Owner registration and 14-day trial — current-main PR #234 fully CI verified (2026-12-28)

- PR #234: https://github.com/assyed159-lab/al-syed-business-suite/pull/234; current head `7ac11b05db075a945ba0d1f990fc912023eb6027`, based on current main with the eight implementation/test paths carried forward from the prior draft.
- All **10/10 GitHub Actions workflows passed** on the corrected current head. Dedicated Owner Registration and 14-Day Trial PostgreSQL run #13 (`52252263143`) passed, including migration application, confirmation-trigger provisioning, duplicate-confirmation idempotency, one 14-day trial, one-device allowance, and authenticated subscription INSERT/UPDATE/DELETE denial. Main application Build #2074 (`52252263041`) passed; all eight other regression workflows also passed.
- An initial test attempt exposed malformed dollar-quote delimiters in the added SQL assertions; fixed on the branch and reran the complete suite successfully. The final tested head is the SHA above.
- PR #234 remains Draft. No production Auth setting, migration, account, subscription, Edge Function or business data was changed. Real Supabase staging and email-delivery verification remain required before production signup activation. No paid resource was created.

## Customer Store Credit permissions — PR #215 additional isolation coverage (2026-12-28)

- Feature head `78155fc77b6440cdf3cc3e98bed5a175e0bee6d8` passed all **10/10 distinct GitHub Actions workflows**, including dedicated Customer Store Credit PostgreSQL run #25 (`52251623894`) and application Build #2068 (`52251623890`). Added cross-business branch mismatch and inactive-branch denial tests.
- PR #215 remains Draft and must not be merged as-is: it is 48 commits behind current main and its Customers UI file overlaps mainline changes. Rebase/port to current main and rerun checks before any review for integration.
- No production migration, customer credit, membership or financial record changed. No paid staging resource was created.

## Owner onboarding continuation — PR #234 current-main port (2026-12-28)

- Ported the existing owner self-registration and one-time 14-day first-shop trial implementation onto latest main checkpoint `be367d48a4ca5b2db60e814443a2be1d75118cce` as Draft PR #234: https://github.com/assyed159-lab/al-syed-business-suite/pull/234.
- Current PR head `560aa486a03bbfe1e6dabf1353a76a2093738713`. The eight implementation paths were compared against changes since the old base; none overlapped with mainline edits. No existing login, Contact Us or deployed shop workflow was intentionally removed.
- Expanded disposable PostgreSQL coverage: replaying email confirmation must not create duplicate group/business/trial; authenticated clients must be denied subscription INSERT, UPDATE and DELETE; unconfirmed signup, first verified signup, owner/admin membership, Main Branch, PKR settings, 14-day window and one-device allowance remain covered.
- PR #234 remains Draft; current-head CI is running (Owner Registration PostgreSQL run #11 and Build #2071 plus regression workflows). No Auth settings, production migration, account, subscription, Edge Function or business data changed.
- Real Supabase staging/email-delivery verification remains a production gate. Do not create paid Supabase branches or activate public owner signup without explicit authorization.

## Customer Store Credit permission isolation tests — PR #215 updated (2026-12-28)

- Added two disposable PostgreSQL regression cases to PR #215: a staff grant in Business B cannot be used with a mismatched Business A identifier, and even an explicit issue grant cannot authorize an inactive branch.
- Updated feature-branch head: `78155fc77b6440cdf3cc3e98bed5a175e0bee6d8`.
- All 10 distinct GitHub Actions workflows for this head completed successfully, including Customer Store Credit PostgreSQL run #25 (`52251623894`), application Build #2068 (`52251623890`), offline reconciliation, inventory permissions, stock transfers, backup, branch-scoped financial RLS, support-ticket RLS, business settings RLS and voucher expiry migration checks.
- PR #215 remains Draft and is not deployed. It is 48 commits behind current `main`; `src/Customers.jsx` also changed on main, so a current-main rebase/port and renewed regression checks are required before considering merge. Do not merge the stale branch as-is.
- No production Supabase migration, Edge Function, customer credit, membership or financial record was changed. No paid staging branch or other paid resource was created.

## Deployment verification — 2026-12-28 (Customer contact on invoices live)

- Exact-main Build #2066 (run `52251229537`) completed successfully and GitHub Pages Deploy #864 (run `52251229386`) completed successfully for checkpoint `b37f238491c3c4e38eb7bfba81dced9c4d37ef8c`.
- PR #233 customer phone/address display in printed/PDF invoices and in-app preview is deployed to the live Pages app: https://assyed159-lab.github.io/al-syed-business-suite/.
- All 9/9 PR workflows passed. This is display-only; no production database, RLS, financial or customer records changed.

## Deployment checkpoint — 2026-12-28 (Customer contact on invoices merged)

- PR #233 merged to `main` as `d9df296fc4eb61f1fcbad71dbe92694173078b62` after all **9/9 reported GitHub Actions workflows completed successfully**; PR was mergeable.
- Printed/PDF invoice and in-app invoice preview display the saved customer phone and address when present. Supports camelCase and snake_case sale fields; generated print HTML escapes contact values.
- Display-only use of existing selected-branch sale data. No new data collection, customer profile, sales, payment, invoice numbering, database or RLS behavior changed.
- Exact-main build and GitHub Pages deployment verification for this merge are pending; do not yet mark this change live.

## Continuation checkpoint — 2026-12-28 (Customer contact on invoices in review)

- PR #233 opened on head `655f6ee5e03c7de5652f116e6154aa9ae20665fc`; CI pending.
- Printed/PDF invoice output and in-app invoice preview now display saved customer phone and address when available.
- Supports normalized camelCase and raw snake_case sale fields; print HTML escapes contact values.
- Display-only use of existing selected-branch sale fields. No new data collection, customer profile changes, sales, payments, invoice numbering, database or RLS behavior changed.

## Continuation checkpoint — 2026-12-28 (Invoice history filters/export merged)

- PR #232 merged as `41624ec46d87bf051d93d7d1272e8a0302d728f4` after **10/10 CI checks passed** and clean mergeable state.
- Invoice history search covers invoice number, customer, date and payment method; adds All / Paid / Partially paid / Unpaid filters, newest-first sorting and visible/total count.
- Adds Export Visible CSV for current filtered invoice rows: invoice number/date, customer, total, received, remaining, payment method and item count. Customer phone/address and free-text notes are excluded.
- Uses shared CSV helper for UTF-8 BOM, CSV quoting and spreadsheet formula-injection protection. Export disabled until selected-branch cloud data is ready or no rows match.
- Read-only presentation/export only. No invoice creation, payment collection, refund, store credit, stock, ledger, database or RLS behavior changed.
- Exact-main Build run #2039 (`52250693962`) and Pages Deploy run #851 (`52250694106`) both completed successfully for main checkpoint `13238a0eb74effcabab8be269ed6d882ae93c75a`; invoice history improvements are live.

## Continuation checkpoint — 2026-12-28 (Invoice history improvements in review)

- PR #232 opened on head `4500522007f40799858f5b76c258bf16c207ac51`; CI pending.
- Invoice history search now covers invoice number, customer, date and payment method; adds All / Paid / Partially paid / Unpaid filters, newest-first sorting and visible/total count.
- Adds Export Visible CSV for the current filtered invoice rows: invoice number/date, customer, total, received, remaining, payment method and item count. Customer phone/address and free-text notes are excluded.
- Uses shared CSV helper for UTF-8 BOM, CSV quoting and spreadsheet formula-injection protection. Export disabled until selected-branch cloud data is ready or no rows match.
- Read-only presentation/export only. No invoice creation, payment collection, refund, store credit, stock, ledger, database or RLS behavior changed.

## Continuation checkpoint — 2026-12-28 (Sales return history merged)

- PR #231 merged as `3cea054ddbb6eb02a1b1d5bef0195435a4aeb1ed` after **10/10 CI checks passed** and clean mergeable state.
- Adds a read-only, selected-branch Return History table with search by invoice, customer, date, refund method/status and return ID; filters All, Pending refund, Refund paid and No cash refund; newest-first ordering and visible/total counts.
- Adds Export Visible CSV for currently filtered return records. Includes date, return ID, invoice, customer, returned/refund amounts, refund method/status and restocked indicator. Excludes customer contact details and free-text return reasons.
- Uses shared CSV helper for UTF-8 BOM, quoting and spreadsheet formula-injection protection. Export disabled until cloud data is ready or no matching rows.
- No return creation, refund confirmation, stock restoration, exchange, cash ledger, database or RLS behavior changed.
- Exact-main Build run #2037 (`52250093534`) and Pages Deploy run #849 (`52250093446`) both completed successfully for main checkpoint `c413ace6d84b1799f7f6c67538bcc6e3196ff3f9`; PR #231 is live.

## Continuation checkpoint — 2026-12-28 (Stock transfer history usability merged)

- PR #230 merged as `7075e692a0c243bfffe6ae9e23211f08d33d2282` after **10/10 CI checks passed** and clean mergeable state.
- Adds search for transfer ID, product, code, date and branch; incoming/outgoing filters relative to selected branch; newest-first order; visible/total count and a distinct no-match state.
- Adds CSV export of currently visible rows with transfer date/ID, product/code, quantity and source/destination branches. Free-text transfer notes are excluded. Uses shared formula-injection-safe CSV helper; disabled until cloud data is ready or no rows match.
- Read-only filtering/export of existing access-controlled cloud transfer rows. No stock movement, transfer creation, inventory, permissions, database or ledger behavior changed.
- Exact-main checkpoint `5b7d7d4f80b2775a1211def7dc7951f843618f5a`: Build run #2035 (`52249412698`) and Pages Deploy run #847 (`52249412602`) both completed successfully; Stock Transfer History improvements are live.

## Continuation checkpoint — 2026-12-28 (Customer directory export merged)

- PR #229 merged as `39d17bfde89275e5b0134f558bd201235fe6fa72` after **10/10 CI checks passed** and clean mergeable state.
- Adds Export Visible CSV to Customer Directory, respecting search, membership filter and sort order. Exports customer name, membership, purchase count, sales total, loyalty points and outstanding balance; excludes phone numbers, addresses and notes.
- Uses shared CSV helper for UTF-8 BOM, quoting and spreadsheet formula-injection protection. Disabled until customer and sales cloud data are ready or no rows match.
- Read-only branch-scoped summary export; no customer profiles, credit, loyalty balances, payments, sales or ledger records changed.
- Exact-main checkpoint `f3d3f317280736f8621257a5b2564cf46f86ed1d`: Build run #2032 (`52248825558`) and Pages Deploy run #844 (`52248825510`) both completed successfully. Customer export is live.

## Continuation checkpoint — 2026-12-28 (Purchase and supplier payment CSV exports)

- PR #228 merged as `eebc8053b36244c48c4af7ff504d7a50e2969dea` after **10/10 CI checks passed** and clean mergeable state.
- Purchase History and Supplier Payment History now each provide an Export Visible CSV action. Exports respect current search and filters, including outstanding/fully paid and Cash/JazzCash/Easypaisa/Bank.
- Purchase export includes date, invoice, supplier, item count, total, paid, remaining and payment-detail status. Supplier-payment export includes date, supplier, amount, method and allocated invoice identifiers. Both omit supplier phone and free-text payment notes/references.
- Uses shared `csvExportUtils.js` for UTF-8 BOM, CSV quoting and spreadsheet formula-injection protection. Export is disabled until cloud data is ready or no visible rows match.
- Read-only exports of branch-scoped existing rows. No purchase/payment posting, allocation, stock, account, ledger, database or RLS logic changed.
- Exact-main checkpoint `062fc258168eb468bec28417706c8379ef6a338c`: Build run #2031 (`52248524728`) and Pages Deploy run #843 (`52248524664`) both succeeded; the exports are live.

## Deployment verification — 2026-12-28 (Purchase and supplier payment history)

- PR #226 Purchase History search and balance filters are **live**. Exact-main checkpoint `bb0dddf8105b256ab1b69b971b10cbd88b04377d`: Build run #2027 (`52247913257`) and Pages Deploy run #839 (`52247913268`) both succeeded.
- PR #227 Supplier Payment History search and method filters merged as `db3601305924d30649c5ee1789814da3ac0f42c1` after **10/10 CI checks passed**. Exact-main Build run #2028 (`52248173500`) and Pages Deploy run #840 (`52248173513`) both succeeded. Adds supplier/date/method search, Cash/JazzCash/Easypaisa/Bank filters, newest-first ordering and visible/total count. Read-only; payment posting and allocations unchanged.
- PR #228 filtered CSV exports for Purchase History and Supplier Payment History is open on head `b729a90ee6aa4377b547407c4e7186fc96531343`; CI pending. Exports only currently visible rows, omits phone and free-text payment notes/references, and uses the shared formula-injection-safe CSV helper.
- No production DB, RLS, payment, supplier balance, ledger or paid resource changes.

## Continuation checkpoint — 2026-12-28 (Purchase history filters merged)

- PR #226 merged as `efbfcc68b1b7184f8aa75dbaba515aca2d22f82c` after **10/10 CI checks passed**; PR reached clean mergeable state.
- Purchase History now supports search by supplier, invoice number and date; filters All / Outstanding only / Fully paid; newest-first ordering; visible/total counts and a distinct no-match state.
- Read-only client-side filtering of existing branch-scoped purchase rows. Purchase posting, supplier payments, stock updates, accounts and ledger logic were not changed.
- Exact-main build and Pages deployment are pending verification for the merge and this status update.
- No production database/RLS, financial record, payment, subscription or paid resource changes.

## Continuation checkpoint — 2026-12-28 (Customer directory sorting)

- PR #225 merged as `77edc45da8c52f3d08af84360cf016110d613bf2` after **10/10 CI checks passed**.
- Customer Directory adds sorting by name A–Z, highest sales, highest outstanding balance and most loyalty points. Existing search and membership filters continue to compose with sorting; visible/total counts and clearer no-match state added.
- Read-only client-side presentation. No customer profile, payment, store credit, loyalty, sales or ledger records modified.
- Exact-main checkpoint `9537bc83ce528e4fdf8fe39b773c9127d68444d6` (Voucher search/status filters) Build #2025 and Pages Deploy #837 succeeded. Customer sorting still awaits its own exact-main build/deploy.
- No production DB/RLS migration, payment, subscription, credit or paid resource change.

## Deployment verification — 2026-12-28

- PR #224 voucher search/status filters are **live**. Exact-main checkpoint `49871cb108a77ba91bbfde9e6e4cae86831bb773`: Build run #2024 (`52247207670`) and Pages Deploy #836 (`52247207599`) both succeeded.
- PR #225 customer directory sorting is open. Adds name A–Z, highest sales, highest outstanding and most loyalty points sorting while retaining existing search and membership filters. Read-only display changes; CI pending.
- PR #224 passed 10/10 checks before merge. No voucher creation/redemption/deletion, payment, customer credit, ledger or production database behavior changed.

## Continuation checkpoint — 2026-12-28 (Voucher list usability)

- PR #224 merged as `8a8c5c7fdcfb76a7d42bcbb1388a157393499567` after **10/10 CI checks passed**.
- Voucher list now supports code search, status filtering (All / Active / Inactive / Expired / Limit reached), alphabetical code ordering, visible/total counts and a distinct no-match state.
- This is client-side, read-only filtering of existing branch-scoped voucher rows. Voucher creation, editing, deletion, redemption and database behavior were not changed.
- Await exact-main build and Pages deployment before marking live.
- Previous exact-main checkpoint `518d5391dd5ea7433f7a99d71205d852032f8088`: expense history filters/export verified live; build #2021 and Pages Deploy #833 succeeded.
- No production database, RLS, payment, ledger, account or paid resource changes.

## Deployment verification — 2026-12-28

- PR #223 expense history search/category filters and safe visible-row CSV export are now **live**. Exact-main checkpoint `518d5391dd5ea7433f7a99d71205d852032f8088`: Build run #2021 (`52246965084`) passed and Pages Deploy run #833 (`52246965098`) passed.
- PR #224 voucher code search/status filters is open; CI is running. Read-only filtering only; voucher creation, redemption and deletion behavior unchanged.

## Continuation checkpoint — 2026-12-28 (Supplier and expense history exports deployed)

- PR #222 supplier register filtered CSV export passed 10/10 checks; squash merge `11d9e0f4b595b16ef95dd688b3c60682c1782fd5`. Follow-up `PROJECT_STATUS.md` commit `b119c05b8a2bc535ceb996b23edf25841d52db41` Build #2019 and Pages Deploy #831 both completed successfully. Supplier export is live.
- PR #223 expense history search/category filter/newest-first ordering/visible-row CSV export passed 10/10 checks; squash merge `c5a91e7e58dd462db80ab602dec3c08ffe15032b`. Export contains date, category, payment method and amount only; excludes free-text descriptions. Existing expense commit and ledger flow unchanged. Verify latest main build/deploy before calling this feature live.
- PR #223 changes are read-only over existing branch-scoped cloud expense history; no financial records, ledger entries, DB schema, RLS, Supabase configuration or paid resources changed.
- Laptop camera scanning remains disabled per owner request; mobile POS and Inventory scanning remain preserved. Offline checkout remains disabled. Sensitive auth, licensing, payment, credit and financial PRs remain staging/owner-approval gated.

## Continuation checkpoint — 2026-12-28 (Supplier CSV export merged; deployment verification pending)

- PR #222 (Supplier register filtered CSV export) passed **10/10 checks** on head `317f3b50f888bb3d4095f4689eae248a6916c993` and was squash-merged to `main` as `11d9e0f4b595b16ef95dd688b3c60682c1782fd5`.
- Supplier Register now exports only currently visible rows after search/balance filters. Export includes supplier name, company, purchase total/count, paid-on-purchases, outstanding and record source; it excludes phone, address and notes. Shared CSV helper provides UTF-8 BOM, escaping and spreadsheet formula-injection protection.
- No supplier, purchase, payment, ledger, database or Supabase state was changed. Verify exact-main build and Pages deployment before calling this export live.
- PR #223 (Expense history search/category filter and safe CSV export) is open, read-only, with 10 CI checks queued at creation. Export includes date/category/payment method/amount only and omits free-text descriptions. Existing expense commit/ledger flow is unchanged.
- Laptop camera scanning remains disabled per owner request; mobile POS and Inventory scanning remain preserved. Offline checkout remains disabled. Sensitive auth, licensing, payment, credit and financial PRs remain staging/owner-approval gated.

## Continuation checkpoint — 2026-12-28 (Supplier register filters merged)

- PR #221 (Supplier register balance filters and sorting) passed **10/10 checks** on head `9342ad57a647d653382a3871ef1e0ed45f2acea0` and was squash-merged to `main` as `c2b61c7f3ed7fb73f457aa66b89c7f88811d686b`.
- Supplier register now supports All / Outstanding only / Settled only filters and sorting by highest outstanding, highest purchases, or supplier name. These are derived client-side views over existing branch-scoped summaries. Existing supplier payment, purchase, and ledger posting paths are unchanged.
- This is a UI-only change; no database, financial records, payments, ledger, permissions, or Supabase resources were modified. Verify exact-main Build and Pages Deploy before calling it live.
- Accounts CSV export is verified live after exact-main Build #2017 and Pages Deploy #829 succeeded. Cash Register and Inventory exports are also deployed and verified.
- Laptop camera scanning remains disabled per owner request; mobile POS and Inventory scanning remain preserved. Offline checkout remains disabled. Sensitive auth, licensing, payment, credit, and financial PRs remain staging/owner-approval gated.

## Continuation checkpoint — 2026-12-28 (Accounts export deployed)

- PR #220 (Accounts period summary and ledger CSV export) passed **10/10 checks** on head `018a51037c7eec0d034f6e462c2cfb40961a3c0b` and was squash-merged to `main` as `deecfb3b6546185752f83c6df3f26c23d4ef4542`.
- Accounts now offers a read-only CSV export for Today, This Month and All Time. It includes the selected branch's summary metrics and all matching branch-scoped ledger entries (not just the 20 recent rows shown in the UI). It uses the shared UTF-8/CSV escaping/formula-injection-safe helper and excludes supplier/customer contact details and free-text notes. The export button is disabled until cloud data is ready. No financial records or ledgers are modified.
- Main Build #2016 (run `52245507911`) was queued at this checkpoint; verify exact-main Build and Pages Deploy before describing Accounts export as live.
- PR #219 Inventory export is now verified live: the subsequent `main` documentation checkpoint commit `342a2d80fab9829f616d986755386c6c552214ab` completed Build #2015 (run `52245044061`) and GitHub Pages Deploy #827 (run `52245044085`) successfully. PR #218 Cash Register export remains live.
- No production Supabase schema, Edge Function, secrets, authentication, subscriptions, payments, stock, sales, cash ledger or other financial records were changed. No paid resources were created. Offline POS checkout remains disabled. Laptop camera scanning remains disabled per owner request; mobile POS and Inventory scanning remain preserved.
- Sensitive draft PRs remain staging/owner-approval gated.

## Continuation checkpoint — 2026-12-28 (Cash Register and Inventory exports)

- PR #218 (Cash Register request search, status filters and safe filtered CSV export) was squash-merged to `main` as `a137116444257b48474495f8b690d06c6c0c4136`. Its exact-main Build and GitHub Pages Deploy checks both completed successfully. This feature is deployed to the live Pages app.
- Cash Register export respects the currently visible branch-scoped request rows and includes date, branch, transaction type, amount, status, reason, notes, review note and request ID. Search covers branch, amount, reason, notes, review note, status, type and ID. CSV text fields are formula-injection guarded; export is read-only and does not approve requests or alter the cash ledger.
- PR #219 (Inventory visible-products CSV export) passed all 10/10 checks on head `268b4370c2febc4f758287159174a11a2994b500`, then was squash-merged to `main` as `3bc3ae9871abad90c562b98863d7228166304b93`. It exports the current filtered set, respecting product search, category and stock-status tabs, and includes item identifiers, category, purchase/sale prices, stock/minimum quantities, stock valuation, expected profit and stock status. It uses the shared CSV helper for UTF-8 BOM, CSV escaping and spreadsheet formula-injection protection. Read-only; no stock records are changed.
- At this checkpoint, PR #219's exact-main Build and GitHub Pages Deploy checks were queued; do not claim the Inventory export is live until both checks complete successfully. PR #218 remains verified deployed.
- No production Supabase schema, Edge Function, secrets, authentication, subscriptions, payments, stock, sales, cash ledger or other financial records were changed. No paid resources were created. Laptop camera scanning remains disabled per owner request; mobile POS and Inventory scanning remain preserved.
- Offline POS checkout remains disabled pending complete real-schema staging validation, payment/tax/discount coverage, idempotent reconciliation and recovery acceptance. Sensitive draft PRs remain staging/owner-approval gated.

## Continuation checkpoint — 2026-12-28 (PR #217 fractional quantity coverage and CI verification)

- PR #217 head is `f7fd5308bb5ade59b671e5287fe28b65307d4f4c` on branch `test/offline-pos-rpc-adapter`. Added a PostgreSQL integration case confirming a fractional jewellery/measurement quantity of 0.25 is accepted by the guarded offline replay and deducts exactly 0.25 from stock.
- Rechecked all 10 GitHub Actions check-runs for this exact head: **10/10 completed successfully**, including application build, dedicated offline POS PostgreSQL reconciliation, inventory permissions, branch financial RLS, support tickets, voucher expiry, supplier-payment backup, cloud stock transfers, business settings, and cloud backup export.
- PR #217 remains **open and Draft**. It is a candidate migration and test/adapter work only; it has not been merged or deployed. The disposable PostgreSQL fixture uses a modeled/test-double `commit_pos_sale`, not the complete production migration chain and real atomic RPC dependency graph. Green CI therefore does not establish full-schema compatibility.
- Offline checkout remains disabled and the replay runner remains unwired in Modern and Classic POS. The current offline payload still lacks proven end-to-end support for tax, split tender, store-credit/customer-balance settlement, returns and voucher redemption. Preserve existing online checkout unchanged.
- Next safe work: broaden the isolated disposable full-migration-chain compatibility harness and offline recovery/payload acceptance tests. Do not apply the candidate migration to production or enable offline checkout without complete real-schema validation and explicit owner approval.
- Current deployed `main` remains `2f131d6f7809aa997feb7c15fb6ff71e9aa04b59`; Build #1999 and Pages Deploy #823 succeeded for that exact commit. PR #217's test commit is not part of `main`; live app is unchanged.
- No production Supabase schema, Edge Function, secrets, authentication, subscriptions, payments, stock, sales, cash ledger or financial records changed. No paid resources were created. Laptop camera scanning remains disabled by owner request; mobile POS and Inventory scanning remain preserved.

## Continuation checkpoint — 2026-12-28 (deployment verification and offline POS integration audit)

- Current `main` is `d41236ec432306a6287002f9f461df85474132b0`. Build #1997 (run `52241200980`) and GitHub Pages Deploy #821 (run `52241200987`) both completed successfully for this exact commit. Live app: https://assyed159-lab.github.io/al-syed-business-suite/.
- Rechecked offline POS integration in both Modern and Classic POS. Cloud-confirmed product/customer snapshots are already cached with business/branch/user scoping, and a fresh cached catalogue is available for read-only offline viewing. The UI explicitly blocks offline checkout.
- The IndexedDB outbox, replay payload builder, and sequential idempotent replay runner exist with focused tests, but the replay runner is not connected to the POS because the required server-side idempotent reconciliation RPC is not yet deployed/validated. Do not wire a client-only replay or enable offline checkout: server-side stock/price validation, duplicate protection, transaction atomicity, invoice confirmation, and conflict handling are prerequisites.
- Additional server contract finding: the current `commit_pos_sale` RPC uses live database prices to calculate totals but does not compare the replay payload's `expected_unit_price` values. Therefore a stale-price replay cannot yet be classified safely as a conflict; adding that check must preserve existing online checkout, idempotency replay, voucher/discount, and later tax/split-tender semantics. This is a concrete blocker for offline checkout, not a reason to alter the current production RPC.
- Existing online POS checkout remains unchanged. No runtime code was changed in this continuation; no production Supabase schema, Edge Function, secrets, authentication, subscriptions, payments, stock, sales, cash ledger, or other financial records were changed. No paid resources were created.
- Laptop camera scanning remains intentionally removed. Mobile POS and Inventory scanning remain preserved and owner-confirmed working.

## Continuation checkpoint — 2026-12-27

- Current `main` is `0d790f6f21f265d4ac4e9717413dfc06d72af115`; Build #1983 and GitHub Pages Deploy #816 both completed successfully for this exact commit. This was a documentation-only checkpoint update; no runtime code changed.
- Revalidated current open licensing/onboarding PR workflows on 2026-12-27: #198 store-credit permissions 10/10 checks pass, but its branch is now 18 commits behind and 11 commits ahead of current `main` (diverged; GitHub reports not mergeable). Do not force-push, merge, or transplant its financial-permission migration without a fresh branch and full revalidation; #199 paid white-label branding 10/10; #200 owner registration/trial 10/10; #201 device licensing/payment review 3/3; #202 additional-shop licensing 3/3. These are CI checks on disposable fixtures, not isolated live Supabase staging or production authorization.
- All five remain Draft/staging-gated. No production migration, Edge Function, storage bucket, subscription entitlement, payment approval, authentication setting, or financial record was changed. No paid resources were created.
- Latest verified runtime-feature commit is `19bc18870bcfe6dea2581f90a650455887cd8841`; Build #1979 (run `52101984538`) and GitHub Pages Deploy #812 (run `52101984562`) both completed successfully for that exact commit. The subsequent documentation-only checkpoint correction is commit `6bc9d406c37fee78afdf3f9ceee361da3dbc3b20`; its Build #1980 and GitHub Pages Deploy #813 also completed successfully. No runtime feature changed in either documentation-only commit. Live app: https://assyed159-lab.github.io/al-syed-business-suite/.
- The persistent cloud-data explanation is already presented in Messages Center under “Cloud inventory & data status”; the top bar retains the Messages bell and unread count. Offline/cloud connection warnings remain visible when the connection is unavailable because they are actionable.
- PR #214 remains Draft and has 11/11 successful checks on `f4623dcf6405793410d9c8d8efa629bddfd9614d`. It changes the production Business Agent authorization and paid-AI provider gate; isolated staging is still required. Do not deploy its Edge Function or alter secrets.
- PR #195 currently has 14/14 successful checks on `785b5a345ad44f178b7caaf8089dbbc105e948f7`, including its dedicated PostgreSQL tax/split-tender workflow, 384 Node tests and production build. It remains Draft because financial RPCs/migrations require isolated staging and explicit owner authorization.
- PRs #198–#202 remain Draft/staging-gated for store-credit authorization, logo storage/entitlement, owner registration/trial, subscription/device licensing and additional-shop licensing. Preserve their dependency order: #200 → #201 → #202.
- Offline POS checkout is not ready: current checkout still refuses offline sale creation. IndexedDB recovery/outbox primitives do not mean offline checkout is implemented. Keep cloud checkout behavior unchanged until the full snapshot, idempotent reconciliation, conflict and recovery flow is validated.
- Laptop camera scanning remains intentionally removed per owner request. Mobile POS and Inventory scanning are preserved and owner-confirmed working; laptop users use manual entry or USB/Bluetooth keyboard-wedge scanners.
- No production Supabase schema, Edge Function, secrets, authentication, subscriptions, payments, inventory, sales, cash ledger or financial records were changed during this continuation. No paid resource was created.

## Hosting and backend portability — PR #207 (2026-12-27)

- PR #207: https://github.com/assyed159-lab/al-syed-business-suite/pull/207.
- Adds a configurable `VITE_BASE_PATH` while preserving `/al-syed-business-suite/` as the GitHub Pages default; `VITE_BASE_PATH=/` builds the app for a future root-domain/own-server deployment.
- Adds build-time `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` overrides while retaining the current production project defaults. These are public client values only; never expose service-role keys or server secrets in the browser bundle.
- CI verifies both the existing GitHub Pages PWA manifest path and the future root-domain PWA manifest path. All 9/9 workflows passed on the final PR commit, including full Node tests, application build, root-path build/manifest validation, and disposable PostgreSQL integration checks.
- Documents exact-origin `APP_ALLOWED_ORIGINS`, staff invitation redirect and Supabase Auth URL settings, plus the staged data/Auth/storage/Edge Function migration order.
- Squash-merged to `main` as `265ca4aa4f6741ad6fdb615e6439d60ba248f1c7`. Main Build and GitHub Pages Deploy both completed successfully. Existing GitHub Pages defaults remain unchanged.
- No production Supabase data/schema/Auth/secrets, billing, domain, hosting, or Edge Function settings changed. No paid resources created.

## Live deployment and current queue — 2026-12-27 (latest verified)

## Hamdan Shah multi-business access and free-cost AI safeguards — PR #214 (2026-12-27)

- PR #214: https://github.com/assyed159-lab/al-syed-business-suite/pull/214. Combines the multi-business membership correction with the explicit paid AI opt-in safeguard so the two Edge Function changes can be staged and reviewed together.
- Multi-business authorization now resolves the selected active branch first, then verifies the caller's membership in that branch's business. Active branch staff assignment remains scoped to that branch. It uses the caller JWT and existing RLS; no service-role access is added.
- Optional paid AI is disabled by default. Both `ENABLE_PAID_AI=true` and a server-side `OPENAI_API_KEY` are required before an OpenAI request can occur. A key alone cannot trigger billable calls. Basic Hamdan Shah mode remains free.
- PR #214 passed all 11/11 checks on final commit `f4623dcf6405793410d9c8d8efa629bddfd9614d`, including Deno type-check, full app build, disposable PostgreSQL security/integration checks, and all regression suites.
- PRs #211 and #213 are closed as superseded by #214. Earlier combined attempt had a duplicate-import Deno check failure; corrected on the final commit, and the final Deno check passed.
- PR #214 remains Draft: the production `business-agent` Edge Function is currently active at v1 and uses a single-membership assumption; deploying the combined authorization and provider-cost behavior without isolated staging validation would be unsafe. No Supabase development branch is available, and no paid branch/compute was created.
- No production Edge Function, secrets, database, billing, subscriptions, inventory, sales, or financial records changed. No paid AI provider calls were made by tests.

- PR #206 — Cash Register staff review controls merged and deployed to `main` as `fb2fee725d88ed4331f677d16e197dd10e525b6f` after explicit owner authorization. All 9/9 PR workflows passed (375 Node tests, production build and disposable PostgreSQL permission integration); main Build #1952 and GitHub Pages Deploy #805 both succeeded. Staff can Approve/Reject only with the active-branch `cash_register.approve` / `cash_register.reject` grants; opening balances, ledger summaries and daily closing remain admin-only. UI-only; no new migration or live financial data change. PRs #204 and #205 are closed as superseded.


- Main includes the scanner lifecycle/laptop camera removal work from PR #197, squash-merged as `69f77b5f6b83e2d066618f6b4a4a9a57555d3573`. Main Build and GitHub Pages Deploy both completed successfully. Mobile POS/Inventory camera scanning is preserved; laptop camera UI/startup is disabled; laptop product search, manual barcode entry and USB/Bluetooth keyboard-wedge scanners remain.
- PR #194 authenticated cloud transaction RPC client tests are merged to main as `293bf59d0062076c7ed495196f903f421e403766` (test-only; no runtime/database behavior change).
- Latest deployed site: https://assyed159-lab.github.io/al-syed-business-suite/
- PR #204 was closed after a test syntax issue; PR #205 was closed as superseded. PR #206 is now merged and deployed after the owner explicitly authorized the exact staff approval/rejection behavior.
- PR #195 POS tax/split tender, #198 Store Credit permissions, #199 paid branding, #200 owner registration/trial, #201 device licensing/payments, and #202 additional shop licensing remain draft/staging-gated. Do not apply their production migrations, change subscriptions/payment state, or enable platform-admin access without isolated staging validation and explicit owner approval. PR #201 depends on #200; PR #202 depends on #201.
- No production Supabase schema, authentication accounts, subscription/payment records, device activations, inventory, sales, cash ledger or financial data were changed by the PR #194/#197 merges.
- Scanner owner confirmation: mobile POS and Inventory scanning work correctly. Preserve these paths. Laptop camera scanning is intentionally removed per owner request; do not resume laptop-camera troubleshooting.

## Current verified development queue — 2026-12-27

- PR #195 — POS tax and split tender: 14/14 workflows passed; financial rollout remains gated for explicit owner review and production migration approval.
- PR #197 — mobile scanner preservation and laptop camera removal: merged to main; Build and Deploy passed. Mobile rear-camera scanning and beep paths remain; desktop camera UI/startup are disabled. Desktop product search, manual entry and USB/Bluetooth keyboard-wedge scanning remain available. Owner reports mobile POS and Inventory scanning work correctly.
- PR #198 — separate issue/redeem store-credit permissions: 10/10 workflows passed; production permission migration remains gated.
- PR #199 — paid white-label branding: 10/10 workflows passed; real Supabase staging verification and subscription entitlement activation remain gated.
- PR #200 — owner registration and first-shop 14-day trial: 10/10 workflows passed; staging, email delivery and platform-admin configuration remain gated.
- PR #201 — device licensing and secure subscription payment review: all 3 dedicated client/build, Deno and disposable PostgreSQL workflows passed. Stacked on PR #200.
- PR #202 — additional paid shop licensing: all 3 dedicated client/build, Deno and disposable PostgreSQL workflows passed. Stacked on PR #201. Additional shops receive no second free trial and remain pending until payment approval.
- PR #206 — Cash Register staff review UI: merged/deployed to main; 9/9 PR workflows passed, 375 Node tests, main Build #1952 and Pages Deploy #805 succeeded. Staff review is limited to explicit active-branch approve/reject grants; opening balances, ledger summaries and daily closing remain admin-only. No migration or live financial data change.
- PRs #195, #198–#202 and #206 are open Drafts. PR #201 depends on #200; PR #202 depends on #201. PR #206 is independent and has no database migration. Do not merge stacked PRs out of order.
- None of these draft candidates has changed production Supabase schema, accounts, entitlements, subscriptions, payment records, devices, inventory, sales or financial data. Real staging and owner authorization remain mandatory for consequential rollout.

## Mobile scanner preservation and laptop camera removal — PR #197 updated (2026-12-27)

- Inventory scanner stops and clears the camera before invoking the decoded-barcode callback; the success beep no longer relies on a fixed timer.
- Mobile/touch POS preview in Modern and Classic layouts remains compact at 210×120 px.
- Camera scanning is restricted to Android/iPhone/iPad/iPod in both POS layouts and Inventory. Windows/macOS laptop camera controls and camera modal are hidden, and direct desktop camera startup is blocked.
- Laptop users retain product search, manual barcode entry and USB/Bluetooth keyboard-wedge scanners.
- Mobile rear-camera selection, native decoder, 10 fps scan loop, audio/beep behavior and existing mobile scanner UI are preserved.
- Added tests that mobile devices retain camera access and Windows/macOS desktop browsers do not.
- Scanner code commit `9d35e058c51d82feef59fbdffc1ed53f5d3707e5` passed all 9/9 GitHub Actions workflows, including production build. A later status-only documentation commit was added; its CI rerun is pending. Owner physical-device verification is still required. Frontend-only; no production database, authentication, payment, financial, inventory, stock or sales records changed.

## Cloud transaction RPC client tests — PR validation pending (2026-12-26)

- Ported the focused authenticated-client contract tests from the stale PR #4 branch onto current `main`.
- Tests cover POS sale, purchase, customer profile, customer payment and supplier payment RPC endpoint, HTTP method, authenticated token, API key, business ID, idempotency key and payload.
- Tests also verify offline/missing-auth rejection before network access, cross-business ID rejection, malformed database confirmations and server error propagation.
- Test-only change; no app runtime code, database schema, production data, or RPC behavior changed.
- Full Node test suite and production build checks pending.

## Legacy backup migration mapping preview — merged and deployed (2026-12-26)

- PR #193: https://github.com/assyed159-lab/al-syed-business-suite/pull/193; squash-merged to `main` as `867d8ed359fbbbe17965e196deff15f819a106e5`.
- All 10/10 checks passed. Main Build run `52074394821` and GitHub Pages Deploy run `52074394819` both completed successfully.
- Added `buildLegacyImportPlan` as a read-only extension of the existing Legacy Backup Dry-Run.
- Recognizes candidate mappings for products, categories, customers, suppliers, sales, purchases, supplier payments, expenses, returns, exchanges, customer credits, stock movements, business settings and invoice settings.
- Separates branch-scoped and unscoped legacy records; does not assume unscoped records belong to the default branch.
- Flags duplicate/missing stable IDs, unknown sections, branch identity checks, financial/cash/stock reconciliation, and business-wide versus device-local settings review.
- Backup screen shows candidate destination, row count, branch scope, readiness status and per-section review checks. There is deliberately no import action.
- Frontend-only preview; no localStorage, Supabase, stock, sales, payments, customer, supplier or settings records were changed. Actual data transformation/import remains blocked pending schema/branch reconciliation and isolated-database verification.

## Cloud transaction RPC client tests — current-main PR validation pending (2026-12-26)

- PR #194: https://github.com/assyed159-lab/al-syed-business-suite/pull/194.
- Test-only coverage for POS sale, purchase, customer profile, customer payment and supplier payment RPC clients.
- Verifies auth headers, business-scoped payloads, idempotency keys, offline/missing-auth rejection, cross-business rejection, malformed confirmations and server error propagation.
- No runtime code or production data changes; full CI/build pending.

## Inventory mobile product cards — merged and deployed (2026-12-26)

- PR #191: https://github.com/assyed159-lab/al-syed-business-suite/pull/191; squash-merged to `main` as `a4d0674e297ffb58c40c4bfde9d21e6db1d7d0b4`.
- All 10/10 PR checks passed. Main Build run `52073342053` and GitHub Pages Deploy run `52073342031` both completed successfully.
- Phone-sized Inventory screens now show compact product cards with name, item code, barcode, SKU, category, purchase/sale prices, current/minimum stock, stock valuation, expected profit, and Edit Details / Update Qty / Add Stock / Delete actions.
- The complete product table remains on larger screens. Search, category filters, All/Low/Out/Reorder tabs and cloud data operations are shared and unchanged.
- Product drawer, category management, stock history and all inventory write paths are unchanged.
- Frontend-only; no Supabase schema, RLS, RPC, product, stock, sales, or financial records changed.

## Customer Store Credit permissions — current-main security draft (2026-12-26)

- Refreshed implementation is PR #192: https://github.com/assyed159-lab/al-syed-business-suite/pull/192, based on the latest `main`.
- All 12/12 PR checks passed, including the dedicated disposable PostgreSQL permission migration test and application build.
- Separate `customers.issue_store_credit` and `customers.redeem_store_credit` grants default to false and are enforced in the UI, invitation sanitizer, and server-side SECURITY DEFINER RPCs.
- Older duplicate drafts #171, #173, #174 and #178 were closed as superseded by #192.
- **Not merged and not applied to production.** This is a security-sensitive migration; owner review and explicit authorization for the exact production rollout are still required. No live permissions, staff memberships, invitations, or customer credit records were changed.

## Laptop camera scanner removal — merged and deployed; owner verification pending (2026-12-26)

- PR #190: https://github.com/assyed159-lab/al-syed-business-suite/pull/190; squash-merged to `main` as `917abe8e3c733e0cc64b38478d92a363c315033b`.
- All 10/10 PR checks passed, including application build and database/security regression checks.
- Main Build run `52072088458` completed successfully. GitHub Pages Deploy run `52072088436` completed successfully.
- Laptop POS (Modern and Classic): camera controls and camera preview are hidden; desktop camera startup is blocked. Product search and USB/Bluetooth keyboard-wedge barcode input remain available.
- Laptop Inventory: camera scan button and modal are hidden/blocked; manual barcode entry and USB/Bluetooth scanner input remain available.
- Mobile POS and Inventory: retain the rear-camera path, existing decoder, 10 fps behavior, audio/beep behavior, and current mobile scanner interface.
- Owner verification is pending. After hard-refreshing the live site, confirm laptop camera buttons are gone and mobile POS/Inventory camera scanning still works.
- Frontend-only. No production database, authentication, payment, financial, inventory, stock, or sales data changed.

## Laptop camera barcode scanner removed; mobile camera scanning preserved — in progress (2026-12-26)

- Owner explicitly requested removing camera-based barcode scanning from laptop because laptop decoding remained unreliable in both POS and Inventory.
- Laptop POS: hide the Open/Stop Camera controls and camera preview in both Modern and Classic layouts; prevent desktop camera startup. Keep product search and USB/Bluetooth barcode scanners that type into the existing product search field.
- Laptop Inventory: hide the Scan with Camera control and block opening the camera modal; keep barcode field manual entry and USB/Bluetooth keyboard-wedge scanners.
- Mobile POS and Inventory: preserve the working rear-camera scanner, native decoder, 10 fps scan loop, audio/beep behavior, and existing UI. The mobile camera flow remains enabled only for Android/iPhone/iPad/iPod user agents.
- Added a shared mobile-device capability helper and unit tests; removed the now-unused laptop camera configuration helper and tests.
- Frontend-only change. No production database, authentication, payment, financial, inventory, stock, or sales data changed. CI/build/deploy checks and owner confirmation remain pending.
- PR #189 camera-startup correction was merged and its main Build and Pages Deploy workflows both completed successfully, but laptop decoding remained unresolved; this removal intentionally supersedes further laptop camera troubleshooting.

## Laptop camera capture-resolution correction — PR candidate (2026-12-26)

- Latest owner confirmation: mobile POS and Inventory scanning are fully working; only laptop decoding remains broken in both modules. Mobile camera selection, decoder, audio/beep, and preview behavior must remain unchanged.
- Inspection confirms both laptop scanners use `html5-qrcode@2.3.8` with ZXing selected. The library's documented default stream is 640×480 when no custom video constraints are supplied; low pixel density can make small retail barcodes difficult to decode on laptop webcams.
- New isolated candidate requests an ideal 1920×1080 stream and 15 fps from the selected desktop webcam, with a browser-negotiated user-facing-camera fallback; desktop decode loop is reduced to 8 fps to balance higher-resolution processing. Mobile keeps its existing environment-facing camera and 10 fps path.
- Added pure unit tests for selected-camera and fallback constraints. This remains a hypothesis-driven desktop-only correction, not a verified device fix. Keep pending owner laptop retest after CI/build/deployment.
- No production database, authentication, payment, financial, inventory, stock, or sales data changed.

## Latest owner confirmation — mobile scanning fully working; laptop decoding still fails (2026-12-26)

- Owner confirms mobile is now fully correct: POS and Inventory camera scanning both work on mobile. Preserve the current mobile decoder, rear-camera behavior, beep/audio path, and mobile preview sizing; do not change or regress these paths.
- Remaining confirmed defect is laptop-only: camera preview opens, but barcode decoding fails in both POS and Inventory.
- PR #187 is already merged/deployed, but its desktop ZXing and physical-camera selection changes did not resolve laptop decoding. Do not repeat those same changes or mark the laptop issue resolved.
- Current shared camera dependency is `html5-qrcode@^2.3.8`; both POS and Inventory use it. Desktop is configured for the bundled ZXing decoder, with mobile retaining its known-working native path.
- Next investigation must isolate the laptop camera track/device and actual decoded-frame behavior (including selected device and capture resolution) before another speculative scanner rewrite. Add diagnostics or a narrowly targeted correction only when supported by code/tests.
- No new scanner fix is deployed from this owner report. No production database, authentication, payment, financial, inventory, stock, or sales data changed.

## Scanner follow-up after owner device retest — PR #187 merged and deployed; device retest pending (2026-12-27)

- Owner confirmed PR #186 was deployed but did not resolve the device issues. Keep it recorded as a failed device fix; do not mark laptop scanning, Inventory beep, or mobile preview complete until owner verifies.
- PR #187: https://github.com/assyed159-lab/al-syed-business-suite/pull/187; squash-merged to `main` as `f25a8ed41eaa540fef5ffccf12c5316060165a20`.
- All 9 PR workflows passed. Main Build run `52069298198` and GitHub Pages Deploy run `52069298161` completed successfully.
- Desktop POS and Inventory explicitly use ZXing and preserve the complete retail barcode format list. Desktop camera selection prefers a labeled physical webcam, excludes known virtual camera labels, and falls back to the browser's user-facing camera if labels are unavailable.
- Mobile POS decoder path is preserved. Inventory scan confirmation beep is scheduled after scanner modal teardown, and duplicate callbacks are blocked within one scan session.
- POS camera preview is constrained to 250×145 px on narrow/touch screens; desktop preview remains 420×280 px.
- Frontend-only. No production database, authentication, payment, financial, inventory, stock, or sales records changed.
- Owner device verification is still pending. Do not mark the reported issues resolved until the owner confirms laptop POS + Inventory decoding, Inventory mobile beep, and mobile POS preview sizing.



- Owner confirmed PR #186 did not resolve the device issues: mobile POS still scans and beeps; Inventory mobile scan reads but gives no beep; laptop camera scanning does not work in POS or Inventory; mobile POS preview remains too large.
- Treat PR #186 as deployed but NOT as a successful device fix. Do not ask the owner to retest until the new corrective build is deployed.
- Desktop POS now explicitly forces the bundled ZXing decoder instead of enabling the browser-native BarcodeDetector based on reported format support; the complete configured QR/retail format list is preserved. Mobile POS keeps its known-working decoder path.
- Desktop Inventory camera now enumerates labeled cameras, prefers a physical built-in/webcam, avoids known virtual cameras, falls back to the browser's user-facing webcam, and explicitly uses ZXing. Mobile Inventory keeps the rear camera and native decoder path.
- Inventory confirmation beep is scheduled after the scanner modal closes so camera teardown cannot interrupt the sound; the scanner accepts only one decoded result per open session.
- POS camera preview is reduced to 250×145 px on narrow or touch-sized screens; desktop preview remains 420×280 px.
- Frontend-only. No production database, authentication, payment, financial, inventory, stock, or sales records changed. CI and device verification pending.

## POS laptop decoding, Inventory beep, and mobile preview follow-up — merged and deployed; owner device verification pending (2026-12-26)

- PR #186: https://github.com/assyed159-lab/al-syed-business-suite/pull/186; squash-merged to `main` as `a97213dd5041afa85983e9a644735782763ace0f`.
- All 9 PR workflows passed, including the application build and inventory permission PostgreSQL integration checks.
- Main Build run `52067466498` and GitHub Pages Deploy run `52067466481` both completed successfully for the merge commit.
- Desktop POS now selects only browser-reported native QR/retail barcode formats and retains ZXing as the alternate decoder; browsers without suitable native support use the full ZXing format list. Mobile POS decoder settings remain unchanged.
- Inventory camera audio is unlocked from the Scan with Camera tap and plays one confirmation beep after a valid barcode is decoded.
- POS camera preview is limited to 300×170 px on narrow screens; desktop retains its 420×280 px preview and full-frame decoding.
- Frontend-only. No production database, authentication, payment, financial, inventory, stock, or sales records changed.
- Owner still needs to verify laptop POS decoding, Inventory mobile beep, and compact mobile POS preview. Do not mark these device issues resolved until confirmed.



- Owner verification after PR #185: mobile POS barcode reading and beep now work; preserve this working behavior.
- Remaining owner-reported issues: laptop POS camera preview opens but still does not decode; Inventory camera reads but has no beep; mobile POS camera preview is too large.
- New targeted change: desktop POS uses BarcodeDetector only for QR/retail formats explicitly reported by that browser, retaining html5-qrcode's ZXing alternate decoder; unsupported/incomplete native support falls back to the full ZXing format list. Mobile POS decoder settings remain unchanged.
- Inventory camera audio is primed synchronously from the Scan with Camera tap, awaited before scanner startup, and plays one confirmation beep only after a valid barcode is decoded.
- POS preview is constrained to 300×170 px on narrow screens, while desktop keeps its 420×280 px viewport and full-frame decoding.
- Added unit coverage for desktop decoder capability selection and mobile decoder preservation.
- Frontend-only. No production database, authentication, payment, financial, inventory, stock, or sales records changed. Automated checks and owner device verification are pending.

## POS compact camera preview, repeat-scan quantity, and mobile audio follow-up — in progress (2026-12-25)

- Owner clarified the laptop camera opens, but its preview window is excessively large/wide; keep full-frame decoding while constraining the visible preview to a compact responsive viewport.
- Mobile camera decoding works, but the audible confirmation beep is still missing. Camera startup now awaits the Web Audio resume promise initiated directly by the Open Camera gesture; successful product scans continue through the normal product-add beep path.
- Repeated scans of the same product were suppressed for 1.8 seconds even after the code had left the camera view. The duplicate guard now tracks actual frame visibility and resets only after the code is absent, allowing a second presentation of the same barcode to increment cart quantity without repeatedly adding while a code remains held in view.
- Apply the same scanner behavior to Modern and Classic POS.
- Frontend-only; no production database, authentication, payment, finance, stock, or sales records changed. Automated validation and owner device verification remain pending.

## POS desktop decoding + mobile scan beep follow-up — merged and deployed; owner verification pending (2026-12-25)

- Owner re-tested after PR #182 and reported no mobile camera beep and no laptop barcode/QR decoding.
- PR #183 merged to `main` as `54b274abea237961fbab2220f5c62616fe30b99d`.
- Restored recognized-product camera scans through the normal `addItem(product, 1)` success path for one confirmation beep; decoded unknown codes retain one beep.
- Preserved mobile rear-camera selection and native-decoder preference. Desktop only now uses the bundled ZXing decoder to avoid incomplete/inconsistent native BarcodeDetector format support.
- Retained desktop physical-camera preference and full-frame decoding; added fallback if camera enumeration is blocked.
- All 10 PR checks passed. Main Build run `51781863815` and Pages Deploy run `51781863824` both completed successfully.
- Frontend-only. No database, authentication, payment, financial calculations, stock quantities, or production business data changed.
- Still requires owner-device verification of mobile beep and laptop QR/barcode decoding. Do not mark this issue resolved until both are confirmed.

## POS camera scan and beep — second corrective pass in progress (2026-12-25)

- Owner confirmed PR #181 did not fix the real device: camera opens, but neither QR/barcode decoding nor audible feedback works. The previous fix is not considered complete.
- Re-inspected the exact html5-qrcode v2.3.8 implementation. The scanner was still restricting decoding to a custom crop and allowing device-native BarcodeDetector selection, which can vary across browser/device implementations.
- New corrective branch `fix/pos-camera-full-frame-zxing-audio`: force the bundled ZXing decoder for consistent cross-device behavior; remove the QR crop entirely so the full camera frame is decoded; keep QR and retail barcode formats enabled.
- Add an immediate camera-button audio confirmation and a distinct decode beep, including when a decoded code is not yet linked to an inventory product. Manual successful product additions retain their beep. Camera startup errors now expose the underlying browser/library error rather than hiding it.
- Changes are frontend-only. No Supabase schema, authentication, payment, financial calculations, stock quantities, or production business data are changed.
- Pending automated tests/build, PR review, merge/deployment, and owner-device verification. Do not mark the camera/beep issue resolved until the owner confirms it works.

## POS camera barcode/QR and audio feedback correction — deployed; device verification pending (2026-12-25)

- Follow-up to the user's report that the camera opened but did not decode codes and no confirmation beep was audible after PR #180.
- PR #181 passed all 10 GitHub Actions checks, including application Build and disposable PostgreSQL/inventory regression checks, and was squash-merged to `main` as `95bb89e248a0c0957bcf9f6bb0863b052884ce42`.
- Modern and Classic POS now explicitly enable QR, Data Matrix, Aztec, EAN/UPC, Code 39/93/128, Codabar, ITF, and PDF417 formats, and use a wide scan window suitable for retail barcodes as well as QR codes.
- Audio feedback now attempts to resume the Web Audio context from suspended/interrupted states before playing the successful-add beep.
- Main-branch Build run #1823 passed; GitHub Pages Deploy run #774 attempt 2 completed successfully and deployed the merged fix.
- Camera decoding and audible feedback still require real-device confirmation after the user refreshes the deployed site.
- No Supabase schema, authentication, payment, financial calculation, stock quantity, or production business data changed.

## Signature 3D Experience — implementation staged for CI (2026-12-25)

- Unified the existing navy/champagne-gold visual identity across the dashboard, sidebar, startup/logo motion, chart comparison bars, and POS surfaces.
- Dashboard/chart additions and POS polish are CSS-only; existing business data, calculations, navigation handlers, checkout, payment, stock, authentication, permissions, and database code are unchanged.
- Touch devices do not receive desktop hover transforms; all added motion respects `prefers-reduced-motion`. The mobile workspace scroll and drawer rules are preserved.
- Work is on branch `feat/signature-3d-experience-20261225`; it is not live unless automated checks pass, the PR is merged, and the main deployment succeeds.

## Voucher expiry Pakistan business-date correction — merged and deployed (2026-12-24)

- PR #98: https://github.com/assyed159-lab/al-syed-business-suite/pull/98; squash-merged to `main` as `777eb15e7a4e68f2f5da434fc488654246aa0684`.
- Voucher default expiry evaluation and the Vouchers screen now use the `Asia/Karachi` business date rather than the device's local timezone.
- Added regression tests for the UTC instants immediately before and at Pakistan midnight.
- All 8 PR CI workflows passed. Main Build run #51530524425 and GitHub Pages Deploy run #51530524366 both completed successfully for the merge commit.
- Frontend and test changes only. No Supabase migration, RPC, Edge Function, authentication, payment, or production business data changed.
- The server-side `commit_pos_sale` expiry guard remains a separate pending migration and still requires live-schema revalidation and explicit owner authorization before production rollout.

# Al Syed Business Suite — Project Status

Last reviewed: 2026-12-26
Repository: `assyed159-lab/al-syed-business-suite`
Production URL: https://assyed159-lab.github.io/al-syed-business-suite/

## Reports date-only parsing correction — merged and deployed (2026-12-24)

- PR #94: https://github.com/assyed159-lab/al-syed-business-suite/pull/94; merged to `main` as `1cf1c588cd1b5c5b5d51ce7519ffc563653cef6e`.
- Corrected the strict `YYYY-MM-DD` date-only matcher in `src/reportDateUtils.js`, preserving the entered business date instead of falling through to timestamp parsing.
- All 7 PR CI workflows completed successfully. Main Build run #1517 completed successfully.
- GitHub Pages Deploy run #685 initially could not find its uploaded artifact; retry attempt 2 completed successfully. Live deployment is confirmed for the merge commit.
- No Supabase schema/RPC, Edge Function, authentication, payment, or live business data changed.


## Release status

The application builds successfully and is deployed through GitHub Pages. The deploy workflow now uses a unique artifact name for each workflow attempt, preventing duplicate Pages artifacts when a failed run is retried.

The app is a working web/PWA release, but it is **not yet a fully completed multi-tenant SaaS product**. Continue using the cloud-connected modules online and keep backups before importing or changing legacy records.

## Cloud-connected modules confirmed in the current source

- Email/password Supabase authentication and business/branch session context.
- Branch-scoped inventory, product categories, stock movement history, and stock adjustments.
- POS checkout through the atomic `commit_pos_sale` database RPC, including cloud stock and voucher updates.
- Purchases and supplier payment workflows through cloud transaction RPCs.
- Expenses through the cloud expense transaction and cash ledger.
- Customer profiles, invoice payments, store-credit issue/redemption.
- Sales invoices, returns, exchanges, and refund confirmation workflows.
- Cloud vouchers and branch stock transfers.
- Cash register requests/approvals, opening balances, daily closing, and cash ledger.
- Dashboard, reports, accounts, and business settings read cloud records for the selected branch.
- Admin cloud backup export for business-scoped records.

These are source-level implementation findings. Each feature still requires real-shop workflow testing with the correct branch, role, and live data before broad customer rollout.

## Live accounting reconciliation audit (read-only, 2026-12-22)

The production database currently contains 12 sales and 3 purchases, but the read-only audit found zero sale-payment rows, zero supplier-payment events, zero cash-ledger entries, and zero stock-movement rows. These existing records therefore do not yet have matching detailed payment/stock audit events. The Accounts screen now warns about sales receipts and purchase payments without matching payment detail; it does not invent payment methods or create cash-ledger entries. Historical cash balances and stock movement history must not be treated as fully reconciled until the owner-reviewed recovery process is completed.

A separate report calculation correction ensures cloud POS receipts are not reduced by change a second time: cloud sales store the applied receipt after change has already been removed, while older browser-local sales may store tender received and still require change deduction. Automated regression tests cover both paths.

No production business rows were changed during this audit.

## Fresh production data-integrity snapshot — read-only (2026-12-24)

A fresh exact-count SQL read against the active Al Syed Supabase project confirmed the following current row counts. No rows were inserted, updated, or deleted:

- Core shop data: 1 business, 1 branch, 2 product categories, 3 products, 2 customers, and 4 suppliers.
- Operational history: 12 sales / 14 sale items, 3 purchases / 3 purchase items, and 3 expenses.
- Payment/accounting evidence: 0 sale-payment rows, 1 legacy `supplier_payments` row, 0 supplier-payment event rows, 0 supplier-payment allocations, and 0 cash-ledger entries.
- Inventory/audit evidence: 0 stock-movement rows; 0 returns, exchanges, stock transfers, and cash-register transactions.
- All 35 listed public application tables reported Row Level Security enabled in the Supabase table inventory.

**Real-inventory readiness gate:** all 3 active product rows are assigned to the single branch and have a category and item code; none has zero or negative stock, and their aggregate quantity is 33. However, there are still zero stock-movement rows, so the provenance of those opening quantities and historic stock changes is not verified. Do not treat the aggregate 33 as an audited opening balance. Before practical shop testing, reconcile stock balances and opening quantities, and reconcile existing sales/purchase/payment records with the correct branch and ledger evidence. Preserve all existing rows; do not manufacture missing payment or stock history. The recorded creation timestamps for the current products, sales, and purchases all fall on 2026-12-20, before the 2026-12-21 stock/payment audit migrations. Their missing movement/payment evidence is therefore legacy-history incompleteness, not proof that the newer transaction paths failed. Do not auto-backfill or fabricate historic evidence; only reconcile from verified source documents.

## Legacy browser backup inspection (implemented and deployed)

A read-only dry-run analyzer and Admin Backup screen panel are deployed for validated local browser backup files. The owner can select a local backup JSON and view key/section shapes, array record counts, branch-scoped versus unscoped sections, and possible duplicate/missing stable IDs. It does not write to localStorage or Supabase and does not infer cloud-table mappings. CI build and regression checks passed for the merged release. These indicators require owner review and are not sufficient to authorize import.

## Backup and data safety

- Local browser backup and Supabase cloud export are separate files.
- Cloud export is an archive; it is **not** a one-click restore into Supabase.
- Legacy browser-local records are not automatically imported into cloud tables.
- Do not delete old browser data or treat an empty cloud list as proof that old local records were migrated.
- Keep a local backup and cloud export before any data migration or production cutover.

## Current limitations and unfinished product work

1. **Legacy data migration:** Provide a safe dry-run importer with duplicate/conflict reporting and reconciliation before migrating older browser-local sales, purchases, customers, invoices, and other records.
2. **SaaS onboarding and Super Admin:** Complete and security-review customer self-registration, Super Admin manual/offline shop registration, shop management, and first-business onboarding.
3. **Subscriptions and device licensing:** The draft integration also contains device activation, subscription payment requests, and trusted server-side payment review. These remain gated. Do not deploy or enable payment-review code until the trusted platform-admin identity and payment-verification controls are formally approved.
4. **Support inbox (merged and deployed):** PR #28 was merged to `main` in commit `1e7b76fce233febc89e4dd244122800f44157e10`. The `support_tickets` migration was applied to the live Supabase project and verified with RLS enabled, three policies, no anonymous access, and no client delete privilege. Build workflow #1303 and GitHub Pages deployment #614 both completed successfully. The support inbox includes platform-admin ticket listing, status updates (`open`, `in_progress`, `resolved`), and customer-visible replies. Platform-wide access remains fail-closed unless the signed-in user has immutable Supabase Auth `app_metadata.platform_admin=true`; ordinary authenticated customers can submit tickets and read only their own tickets. The platform-admin identity has not yet been designated, so the management screen is deployed but privileged access remains intentionally unavailable until that owner-only setup is approved.
5. **Device-local preferences:** Some legacy invoice/print preferences and cached settings remain browser-local; distinguish per-device preferences from business-wide settings and migrate only what should sync.
6. **Social and AI automation:** Facebook/Instagram publishing workflows, TikTok integration, AI promotions, AI business assistant, and scheduled WhatsApp reports need separate implementation and external account authorization.
7. **Native Android distribution:** The current release is a web/PWA experience; a Play Store-ready Android package and release process are not yet verified.
8. **Final shop acceptance:** Run an end-to-end acceptance checklist with real products, barcode scanning, cash/JazzCash/Easypaisa, returns, purchase payments, branch switching, staff permissions, and backup recovery.

## Production activation prerequisites for dual shop registration

The implementation is in draft PR #13 and must remain inactive until the platform owner completes these external setup steps:

- Designate the correct Supabase Auth account by setting immutable `app_metadata.platform_admin=true`; never use user-editable user metadata.
- Add the production GitHub Pages URL to Supabase Auth allowed redirect URLs.
- Configure a verified SMTP sender for owner invitations and password setup.
- Configure the Resend API key and verified sender address as Supabase Edge Function secrets.
- Approve the exact production migration and Edge Function deployment window.
- Verify offline payment evidence manually before marking a manual registration or online payment as active.

The implementation's activation checklist is in `docs/dual-shop-registration-activation-checklist.md` on PR #13.

## Live Supabase security observations (read-only, 2026-12-22)

- Supabase Auth leaked-password protection is currently disabled; enable it before opening public owner registration.
- The security advisor reports 33 SECURITY DEFINER functions executable by authenticated users. The sampled operational RPCs require `auth.uid()` and branch/business permission checks; the live privilege query found no anonymous EXECUTE on these functions. Continue reviewing the full set rather than treating the advisor warning as automatically harmless.
- The advisor reports two RLS-enabled tables without policies: `business_transaction_requests` (private idempotency registry) and legacy `supplier_payments` (direct client SELECT is intentionally revoked; backup export uses a narrow admin RPC). Preserve these boundaries.

## Security and deployment rules

- Never place Supabase service-role/secret keys in browser code.
- Keep database authorization enforced by RLS and trusted RPCs; do not replace atomic transaction RPCs with direct browser table writes.
- Do not apply unreviewed migrations or enable subscription/payment activation merely to make a screen appear complete.
- Merge and deploy only after relevant CI checks pass; verify the production deployment workflow afterward.
- Preserve existing business data and retain rollback/backup options during all migrations.

## Next work sequence

1. Finish the remaining cloud/data migration and role/permission verification without changing live business data.
2. Complete the Super Admin manual shop registration and owner onboarding behind a secure authorization boundary.
3. Complete the staff module/action permission rollout only after the stale draft is safely rebased onto current `main`, its full combined CI passes, the live schema and migration order are revalidated, and the required production rollout approval is obtained.
4. Finish subscription/device licensing only after platform-admin identity, SMTP/email delivery, and payment verification controls are approved.
5. Complete social/AI integrations and final shop acceptance testing.


## Branch-scoped financial read fix (merged 2026-12-22)

PR #31 merged as commit `ce3a81c074088654b94be3940bf7d5e46b1faa68`. Root cause: migration `202612210043_remove_cross_branch_financial_policy_bypasses.sql` removed legacy permissive SELECT policies but left only restrictive branch policies. PostgreSQL therefore returned zero visible rows to authenticated users even though financial records existed.

- Added branch-scoped permissive SELECT policies paired with the existing restrictive `has_branch_access(..., 'view')` checks for sales, sale items, expenses, purchases, purchase items, cash ledger entries, cash register transactions, and sale payment ledger rows.
- Added PostgreSQL integration CI proving assigned-branch rows are visible and other-branch rows remain hidden.
- All six PR workflows passed: build, branch financial read RLS, business settings RLS, support tickets RLS, cloud backup export, and cloud stock transfer.
- Applied the migration to the live Supabase database and verified as the authenticated owner: 12 sales (Rs. 15,650 total, Rs. 2,920 recorded profit), 3 expenses (Rs. 701), 3 purchases (Rs. 3,300), and 14 sale-item rows are now visible under RLS.
- No existing business records were modified. Today's sales can still correctly show zero when no sale was recorded on the current date; latest existing sale date in Pakistan timezone is 2026-12-19.


## Report CSV formula-injection protection (merged 2026-12-22)

PR #32 merged to `main` as commit `cda7b278246ab4d6ee442abb244c6c8a1330f821`.

- Business Reports CSV export now neutralizes untrusted text values beginning with spreadsheet formula markers (`=`, `+`, `-`, `@`, including leading control/space characters) before quoting.
- Finite numeric values, including negative amounts, remain numeric cells; ordinary product names and phone-number strings remain unchanged.
- Added regression tests for formula-like text, embedded quotes, UTF-8 BOM, CRLF rows, and numeric values.
- All six PR checks passed: application build, branch financial read RLS, business settings RLS, support tickets RLS, cloud backup export, and cloud stock transfer.
- No database migration or production business-data changes were required.
- GitHub Pages deployment for the merge commit must be verified before describing this fix as live.


## Dashboard customer count correction (merged 2026-12-22)

PR #33 merged to `main` as commit `885dde9cbf73ea2490da5467f12f8ea1fd68546c`.

- The online Dashboard now loads the registered customer count from the selected branch's cloud customer records, including customers who have not yet made a sale.
- If the cloud count cannot be loaded, the metric displays `—` rather than a misleading partial count. Offline mode retains its local sales-history fallback.
- No database schema or business-data changes were made.
- All six PR checks passed: build, branch financial read RLS, business settings RLS, support tickets RLS, cloud backup export, and cloud stock transfer.
- GitHub Pages build and deployment for this merge are running; verify their completion before describing the correction as live.


## Inventory module server-side permission enforcement (draft PR)

A new draft implementation is being prepared on branch `feature/inventory-server-permission-enforcement`.

- Adds a database helper where an explicit nested `inventory` permission object overrides legacy flat flags; missing/false/non-boolean nested grants deny access. Legacy-only memberships retain their previous behavior as a compatibility fallback.
- Applies server-side action checks to product create, product edit, product archive, and stock adjustment RPCs.
- Extends trusted staff membership provisioning to validate and persist nested inventory grants.
- Updates the staff invitation Edge Function to preserve only the supported inventory action booleans.
- Adds migration contract tests and rollout documentation.
- Not merged, not deployed, and not applied to production. Existing staff invitation behavior and production database remain unchanged until reviewed and approved.


## Inventory module permission enforcement — deployed 2026-12-22

- Server-side inventory module/action permission enforcement merged from PR #37 (ede77db4009181b493af3e546dada8f7562b0fbc).
- Production Supabase migration inventory_module_permission_enforcement applied successfully; recorded as migration version 20261222161622.
- Verified in production: has_branch_module_access, inventory stock adjustment RPC, and the nested inventory product-read policy are present.
- Deployed invite-branch-staff Edge Function version 3 with JWT verification enabled. The function validates supported inventory action booleans and passes them to the service-role-only membership provisioning RPC.
- Inventory permission UI merged from PR #34 (6cd665118de5611db5c51ddd1d832381f46ed2d2).
- Follow-up PR #38 (d54271943414df8917145311792fdb57c0bd81f0) enabled the Inventory permission checkboxes, nested permission updates, and branch assignment permission summaries.
- PR #38 verification: 7/7 CI workflows passed, including the dedicated disposable-PostgreSQL inventory permission integration test.
- GitHub Pages build and deployment for PR #38 commit completed successfully.
- Existing staff permissions were not bulk-modified; legacy flat permission documents retain backward-compatible behavior. New inventory grants are assigned through the staff invitation flow.
- Production schema and Edge Function are live; no staff invitation or permission assignment was sent as part of this deployment.


## POS fractional quantities and payment mapping — merged 2026-12-23

PR #40 merged to `main` as commit `d396415d7c3cc1a3eb3b869ba794dcb58ceb27be`.

- POS now accepts fractional sale quantities from 0.001 to 999999 with up to three decimal places, matching the existing PostgreSQL `numeric(14,3)` sale-item quantity contract.
- Cart quantities can be edited directly; stock validation uses stable product IDs where available, avoiding ambiguous duplicate product-code matches.
- The POS payment label `Bank Transfer` is normalized to the server RPC value `bank`, so it is no longer silently categorized as `other`.
- Added unit tests for valid/invalid fractional quantities and payment-method normalization.
- All seven PR checks passed, including application storage tests/build and the existing PostgreSQL integration checks.
- No database migration or production business-data changes were made.
- GitHub Pages deployment for commit `d396415d7c3cc1a3eb3b869ba794dcb58ceb27be` must be verified before this POS fix is described as live.

## POS fractional quantity and bank transfer fix — deployed 2026-12-23

- GitHub Pages deployment run #51243360299 completed successfully for main commit `19b92fb062ab73e7032f7aac13e96602bec807c6`, which includes the POS fix merged as PR #40 (merge commit `d396415d7c3cc1a3eb3b869ba794dcb58ceb27be`).
- The earlier deployment attempt for the merge commit was cancelled when the newer main-branch deployment superseded it; the final deployment for the newer main commit succeeded.
- No owner action, database migration, or repeat setup is required for this code deployment.

## Production verification of cloud stock transfers and backup RPC — 2026-12-23

A read-only review of the live Supabase project confirmed that the stock-transfer and legacy supplier-payment backup database migrations are already recorded in production migration history:

- `20261222101016 cloud_stock_transfers_atomic`, followed by `20261222101049 restrict_stock_transfer_rpc_execute` and `20261222101202 stock_transfer_fk_indexes`.
- `20261222102020 supplier_payments_admin_backup_rpc`.
- The live `stock_transfers` table exists with RLS enabled and a business-admin-only SELECT policy.
- The live `commit_stock_transfer` RPC is SECURITY DEFINER with an empty search path; authenticated execution is allowed and anonymous execution is denied.
- The legacy supplier-payment backup RPC is also SECURITY DEFINER with an empty search path; authenticated execution is allowed and anonymous execution is denied.
- Current `main` already contains the cloud stock-transfer UI/client and cloud backup export code. Draft PR #2 and PR #3 are stale/diverged historical implementation branches; do not merge them blindly or repeat their migrations.
- This review was read-only. No production schema, permissions, business rows, stock, or backup files were changed or exported.

## Supabase security advisor review — 2026-12-23

- Current Supabase security checks report leaked-password protection disabled. This is an Auth-level security setting and must be enabled by the project owner before public self-registration or broad external rollout; it was not changed during this review.
- The advisor also flags 34 authenticated-callable SECURITY DEFINER functions. This warning is not by itself proof of an authorization bypass: several are intentional transaction RPCs with explicit business/branch checks and a fixed empty search path. Continue function-by-function review, especially administrative helpers, before public SaaS onboarding.
- No security setting, function grant, RLS policy, or production data was changed during this review.

## Follow-up security review — 2026-12-23

- Rechecked the full live SECURITY DEFINER inventory: 34 functions are callable by authenticated users, none are executable by `anon`, and all 34 have an explicitly empty `search_path`. This is a privilege-inventory result, not a blanket security approval; function bodies still require authorization review.
- Reviewed the live module-permission helper used by inventory RPCs. Unlike the separate `has_branch_access` helper, `has_branch_module_access` checks an active membership and module/action grant but does not itself join the branch or require `branches.is_active=true`. The product-save and product-archive RPCs therefore need a focused inactive-branch authorization regression review before staff permissions are treated as fully enforced.
- A read-only count found zero active staff memberships on active or inactive branches at the time of review, so no current staff assignment was identified as exposed by this helper discrepancy. No membership, branch, product, stock, or business data was changed.
- Draft PR #1 (`security/staff-module-permissions`) remains unmerged and must not be deployed as-is. Its migration filename is `20261221080000_staff_module_permissions.sql`, while production migration history already contains `20261222161622 inventory_module_permission_enforcement`; the proposed migration version is older than the latest applied production migration and needs a fresh, correctly ordered migration/rebase before any production rollout. Its existing CI fixture passing does not remove this live migration-order blocker.
- The report CSV formula-injection protection is already present in current `main` via `src/csvExportUtils.js` and `tests/csvExportUtils.test.js`; the old draft PR #29 is stale/duplicative and should not be merged or repeated.
- This review was read-only. No production migration, function grant, RLS policy, Edge Function, business record, or user setting was changed.

## Active-branch module permission enforcement — merged and deployed (2026-12-23)

- The earlier draft PR #41 was superseded and closed; its duplicate migration must not be applied separately.
- PR #45 merged as `22d6f7529f42c7117d1010e0d1c70b07270f53ad`; all 8 CI checks passed.
- Production migration `enforce_active_branch_module_permissions` was applied after owner authorization. Read-after-apply verification confirmed staff module access requires an active branch, anonymous execution is denied, and authenticated execution remains available.
- No business rows, memberships, branch assignments, products, stock, sales, or cash records were modified.
- Inventory remains the only module with explicit server-side module/action checks. POS sales, purchases, expenses, customer payments, returns/exchanges, supplier payments, and related transaction RPCs still rely on the broader branch-level permission contract. Cash request review, opening balances, and daily closing have explicit business-admin checks.
- Full module/action permission rollout remains a shop-readiness blocker. Do not interpret inventory controls as complete staff authorization across the suite.
- The read-only RPC privilege audit found fixed function-level `search_path` on the reviewed SECURITY DEFINER functions and no anonymous/PUBLIC execute grants. This is a grant/search-path finding, not blanket proof of correct business authorization.

## Cloud-only staff management UI — merged PR #42 (2026-12-23)

- PR: https://github.com/assyed159-lab/al-syed-business-suite/pull/42
- Branch: `fix/cloud-only-staff-management`; tested head `b9c599a8595b6c9ff559c1203628b846de39f5b4`; squash merge commit `ae13b10f51ebc654574f72f4938baa6e93ff19cc`.
- Replaced the obsolete local username/PIN staff management screen with the existing Supabase Auth email-invitation and cloud branch-membership workflow as the single staff-management path.
- Existing browser-only local records are not read, modified, or deleted; the screen explains that such records are not cloud login accounts.
- Retained legacy branch-level permissions and separate Inventory module/action permission controls. Explicitly tells administrators that Sales, Refund, Cash Approval, and Reports module/action permissions are not yet complete.
- Added `tests/userManagementCloudOnly.test.js` to guard cloud-only staff management, legacy record preservation, and independent Inventory permission controls.
- All 8 PR checks passed: build/test suite, business settings RLS, cloud stock transfers, support tickets RLS, supplier-payment backup, branch financial read RLS, cloud backup export, and inventory permissions PostgreSQL integration.
- No production Supabase schema, Auth users, branch memberships, permissions, or business data were changed. Deployment is triggered by the merge and must be verified before calling this change live.

## Staff invitation preflight hardening — merged PR #43 (2026-12-23)

- PR: https://github.com/assyed159-lab/al-syed-business-suite/pull/43
- Branch: `fix/staff-invite-preflight-validation`; tested head `7c2bf108011ad8525a7735d0e9643656cd8b8691`; squash merge commit `3f039949352c503fa2d425d477ee9fbc1cbf0e70`.
- Added preflight checks to `supabase/functions/invite-branch-staff/index.ts`: reject an inactive branch and reject a business with no `group_id` before creating an Auth invitation. This prevents orphan invitations when the membership RPC or staff login prerequisites would fail.
- Corrected the Edge Function README: the current login resolver supports branch staff through a `business_members.role='staff'` row, no group-member row, a group-linked business, and an active branch membership. The prior note claiming both business and group membership rows were required was stale.
- Corrected User Management copy: successful cloud login currently clears the legacy `alsyed_suite_users` local key, so the UI no longer claims those browser records remain preserved.
- Added `tests/staffInvitationPreflight.test.js`; all 8 PR checks passed (build/test suite, business settings RLS, cloud stock transfer, support tickets RLS, supplier payment backup, branch financial read RLS, cloud backup export, inventory permission PostgreSQL integration).
- Supabase Edge Function `invite-branch-staff` deployed to production version 4 with `verify_jwt=true`. Read-after-deploy verification confirmed both the active-branch and group-link guards are present in deployed source. No secrets, Auth users, staff memberships, or business data were changed by deployment.
- Read-only production audit: HS Jewelers and cosmetics is linked to an Al Syed Group and has one active branch; zero active branch staff memberships were found. The end-to-end invite email acceptance and first staff login test is still outstanding; do not mark staff onboarding fully shop-ready until that controlled test passes.
- Broader Sales, Refund, Cash Approval, Reports, and other module/action staff permissions remain incomplete. The inactive-branch module helper was merged and applied through PR #45 with owner authorization; the old draft PR #41 is closed as superseded.

## Cloud backup read-only integrity inspector — merged and deployed (2026-12-23)

- PR #44: https://github.com/assyed159-lab/al-syed-business-suite/pull/44
- Branch: `feature/cloud-backup-readonly-inspector`; tested head `fafda74e44bb824d1e919a6d44cf13a25e09c3ed`; squash merge commit `2ded07c636e3e2721d58dde47bc2de76251e0f9d`.
- Adds an Admin Backup screen tool to inspect a downloaded Supabase cloud export without importing it or changing localStorage/database records.
- Validates archive format/version, single-business identity, table names and row shapes, per-table record-count manifest, and total record count.
- Reports duplicate stable IDs, rows missing a stable ID, and rows whose `business_id` differs from the archive's selected business.
- Branch membership duplicate detection uses the composite identity `(branch_id, user_id)`, so a staff member assigned to multiple branches is not falsely reported as a duplicate.
- Explicitly warns that this is not a cloud restore, and does not verify all foreign keys, stock/cash reconciliation, Supabase Storage files, or Auth identities.
- All 8 PR checks passed, including application build and PostgreSQL integration checks. The merge commit's GitHub Pages build and deployment both completed successfully.
- Read-only file inspection only: no Supabase RPCs, database writes, migrations, localStorage writes, or Edge Function changes. This feature must not be treated as a restore solution.


## Latest security and AI agent work — 2026-12-23

- PR #45: https://github.com/assyed159-lab/al-syed-business-suite/pull/45
- PR #45 was rebased onto current main, all 8 CI checks passed, and it was squash-merged as `22d6f7529f42c7117d1010e0d1c70b07270f53ad`.
- Production migration `enforce_active_branch_module_permissions` was applied successfully to Supabase project `aislofgcolnmkredddab` after the owner explicitly authorized full development/production work.
- Read-after-apply verification confirmed `has_branch_module_access` requires `branches.is_active = true`, `anon` cannot execute it, and `authenticated` retains the required execute grant. Migration history now includes version `20261223053533`.
- No business rows, staff memberships, branch assignments, products, stock, sales, or cash records were modified by this migration.
- PR #45 merge commit GitHub Pages Build and Deploy both passed.

## In-app Business Agent — deployed; display name Hamdan Shah

- PR #46: https://github.com/assyed159-lab/al-syed-business-suite/pull/46
- PR #46 merged to `main` as commit `608a8b6cdc8f81ff7ed46e98e23095c6591116e3`; its JWT-protected Supabase Edge Function and web UI were deployed after all 8 CI checks passed.
- The backend verifies the Supabase JWT, allow-listed origin, business membership, selected active branch, and active branch assignment for staff. It uses caller authorization/RLS and does not use a service-role key for business access.
- Only allow-listed aggregate dashboard values are available to the optional provider; customer names, phone numbers, addresses, invoice line items, and other PII are excluded. The assistant is read-only and must not claim to create sales, edit stock, approve cash, issue refunds, send messages, or change settings.
- Basic mode works without a paid provider secret. `OPENAI_API_KEY` remains unconfigured; advanced AI provider usage is not active and no paid AI usage has been started.
- PR #48 renamed the in-app assistant display name to **Hamdan Shah** and merged as commit `7533f0d517a55a1c4286ec42177d98b69a6aa82c`. The change updates the chat heading, welcome message, local assistant self-introduction, and accessibility label; it does not change the product brand **Al Syed Business Suite** or the agent's security boundaries.
- PR #48 passed all 8 required CI checks. GitHub Pages Build and Deploy both completed successfully for the merge commit.
- The assistant is deployed, but its advanced provider mode remains inactive until the owner separately approves and configures a provider secret.

## POS Sales create and discount permissions — merged and deployed (2026-12-23)

- PR #52: https://github.com/assyed159-lab/al-syed-business-suite/pull/52
- Merged to `main` as `28b38b7310bacfe3f9d4d8046fb6408a056ed369` after all 8 required CI checks passed, including the dedicated disposable-PostgreSQL permission integration test.
- Staff invitation UI now exposes separate `Create Sale` and `Apply Discount` controls. The invitation Edge Function validates only the supported literal-boolean Sales grants and sends them through the trusted service-role-only membership provisioning RPC.
- Production migration `sales_create_discount_permissions` was applied successfully; Supabase migration history records version `20261223060244`.
- POS checkout now requires the explicit nested `sales.create` grant when that Sales permission object is present. A non-zero final manual/voucher discount additionally requires `sales.discount`.
- Explicit nested denials are preserved. Legacy memberships that have no nested Sales permission object retain the existing branch-level create fallback for compatibility; existing staff memberships were not bulk-modified. Therefore this is not yet a blanket reauthorization of all historic staff accounts.
- Supabase Edge Function `invite-branch-staff` deployed as version 5 with JWT verification enabled. Read-after-deploy verification confirmed the new Sales grant validation is active.
- Read-after-apply database checks confirmed the POS sale and discount guards are active, the provisioning RPC persists Sales grants, `service_role` can execute it, and `authenticated` / `anon` cannot.
- GitHub Pages Build and Deploy both completed successfully for the merge commit.
- No staff invitation, membership, existing sale, stock, cash, or other business record was changed during rollout.
- Controlled end-to-end invitation acceptance and first staff login testing remains outstanding and requires an owner-approved test email.
- Other detailed module/action permissions (Purchases, Expenses, Customer Payments, Returns/Exchanges, Refunds, Cash Approval, Reports) remain unfinished. Do not describe all staff permissions as complete or call the suite shop-ready yet.

## Returns / Exchanges cloud loading fix — merged (2026-12-23)

- PR #55: https://github.com/assyed159-lab/al-syed-business-suite/pull/55
- Merge commit: `16a197dc8d5c3b77a5a238ca33e598e5ad51d9b7`
- Fixed the Returns screen loader to capture all four results from `Promise.all`, including cloud sales exchanges, before updating component state.
- Added `tests/returnsCloudLoad.test.js` regression coverage for the fourth result, exchange fetch, and state update.
- All 8 required PR CI checks passed. Main-branch production build passed.
- GitHub Pages deployment initially encountered a transient artifact metadata lookup failure after successful build and artifact upload. A retry was started; final deployment retry status must be checked before treating the site deployment as confirmed.
- No Supabase schema, permissions, or business records were changed.

## Local backup restore regression coverage — merged and deployed (2026-12-23)

- PR #57: https://github.com/assyed159-lab/al-syed-business-suite/pull/57
- Merge commit: `ae8cbae2dff21013bf38e1346f15ccf29d8d88ff`
- Added isolated localStorage-style tests for successful restore, stale business-section cleanup, preserving local and Supabase session keys, preserving unrelated browser preferences, rollback after a simulated storage write failure, and invalid-input rejection without mutation.
- All 8 required CI checks passed. Main Build and GitHub Pages Deploy both passed for the merge commit.
- This verifies the browser-local restore utility only. The Supabase cloud export remains an archive, not a one-click database restore. Cloud restore still needs a separate dependency-safe plan and isolated recovery test.
- No Supabase schema, cloud records, or live shop data were changed.

## Remaining staff authorization gaps — audit finding (2026-12-23)

- `permissionUtils.js` already defines action names for Sales returns, refund payout confirmation, exchanges, and cash-register request/review, but the live RPC guards do not yet enforce all of those module-specific actions.
- `commit_sales_return` and `commit_sales_exchange` still use the generic branch-create check; `confirm_sales_return_refund` also uses generic branch-create access.
- Cash request creation still uses generic branch-create access; cash approval/rejection remains business-admin-only in the database function.
- Reports and Cash Register are admin-only in the current app navigation. They are not exposed as staff pages.
- Do not expose new staff permission toggles until matching database RPC enforcement and PostgreSQL denial/grant tests are implemented.
- PR #54 (Purchases, Expenses, Supplier Payments, Customer Payments) remains unmerged pending explicit owner approval for the production security migration. Its CI checks passed; no production migration or Edge Function change has been applied.

## Sales return, refund payout and exchange permission enforcement — merged and deployed (2026-12-23)

- PR #59: https://github.com/assyed159-lab/al-syed-business-suite/pull/59
- Merge commit: `392180e5fcb8ccefa2b68ce1d34f999efc5bc1bb`
- Added separate staff actions: `sales.create_return`, `sales.confirm_refund_payout`, and `sales.create_exchange`.
- Database migration patches the existing transaction RPC guards in place with exact-one anchor checks, preserving their underlying return/refund/exchange transaction logic.
- Trusted staff provisioning RPC validates and persists the three literal-boolean grants; the invitation Edge Function whitelist and Staff Management UI expose independent controls.
- Disposable PostgreSQL integration fixture covers denied-by-default, explicit allow, explicit deny, and provisioning persistence for all three actions. Invitation/UI/migration regression tests were added.
- All 8 required CI checks passed, including the disposable PostgreSQL integration job. Main Build and GitHub Pages Deploy both passed for merge commit `392180e5`.
- Production Supabase migration and Edge Function deployment have **not** been applied. They remain pending coordinated owner authorization and live verification.

## Cash Register permission audit — remaining work (2026-12-23)

- Current `create_cash_register_request` uses the generic legacy branch `create` grant for both cash-in and cash-out requests; separate `cash_register.request_cash_in` and `cash_register.request_cash_out` enforcement is not yet wired.
- Current `review_cash_register_request` allows only business admins to approve/reject. It does not yet consume distinct `cash_register.approve` and `cash_register.reject` grants.
- Cash Register is currently excluded from the staff navigation allow-list, and the component renders review actions only for admin users. Do not add staff invitation checkboxes until database RPC enforcement, membership permission loading, and UI visibility are implemented together.
- Opening balance and daily closing remain admin-only and are not part of the staff approval grants.

## Cash Register permission implementation — tested PR awaiting coordinated rollout (2026-12-23)

- PR #61: https://github.com/assyed159-lab/al-syed-business-suite/pull/61
- Branch: `feature/cash-register-module-permissions`
- Latest tested head: `1d444ed38caa08bfb1ec6f59f30e3a6cb8612167`
- Added separate `cash_register.view`, `request_cash_in`, `request_cash_out`, `approve`, and `reject` grants.
- Existing cash request/review RPCs are patched in place; approval/rejection checks resolve the request's branch before evaluating the correct action.
- Added a user-scoped RPC returning only the caller's own active branch permission document. Staff Cash Register page is available, but opening balances, ledger balances, and daily closings remain admin-only.
- Invitation Edge Function accepts only the supported literal-boolean cash permissions.
- Disposable PostgreSQL integration tests passed for provisioning, denied cash-out without grant, allowed cash-in, denied approval without grant, allowed approval with exactly one ledger entry, denied rejection without grant, allowed rejection with no ledger entry.
- All 8 required CI checks passed, including Build and PostgreSQL integration. The first CI attempt exposed a test-regex syntax issue and JSX conditional-layout error; both were fixed and the latest full check run passed.
- PR #61 is intentionally kept in Draft because its migration and invitation Edge Function update must be coordinated with the earlier Sales lifecycle permissions rollout. No production Supabase migration or Edge Function deployment has occurred.

## Production rollout gate

- PR #54 (purchase/expense/payment permissions), PR #59 (Sales return/refund/exchange permissions), and PR #61 (Cash Register permissions) contain production security changes that still require coordinated deployment and live verification.
- GitHub Pages deployment does not apply Supabase database migrations or deploy Edge Functions. Do not describe these server-side permissions as active until both the database migration and corresponding invitation Edge Function version are applied and verified.

## Cloud backup export coverage hardening — tested (2026-12-24)

- Branch: `test/cloud-backup-export-coverage`
- Added an exact 31-table export manifest assertion so a missing or unexpected table in the cloud backup archive is caught by CI.
- Added pagination coverage proving a final partial page is included instead of silently truncating records.
- Added a 50,000-row per-table boundary test proving the export fails closed when the next page contains additional data.
- Build, Cloud Backup Export, and supplier-payment PostgreSQL checks passed on the feature branch.
- The cloud archive remains export-only; safe dependency-aware cloud restore is still unfinished. No production business data, database schema, or Edge Function was changed by this test-only work.

## Supabase security recheck — read-only (2026-12-24)

- Supabase Security/Performance checks report leaked-password protection disabled; keep public owner registration gated until the project owner enables it.
- The linter flags 34 SECURITY DEFINER functions as callable by authenticated users. A live ACL expansion found 34 with authenticated EXECUTE, zero with anon EXECUTE, zero with PUBLIC EXECUTE, and all 34 have an explicit function-level `search_path` setting. A source scan found an `auth.uid()` reference in all 34; this is only a screening result and does not prove each function's business/branch authorization is correct.
- The same review found four tables with multiple permissive authenticated SELECT policies: `business_members`, `business_settings`, `businesses`, and `vouchers`. These are performance/policy-composition review items, not proof of cross-tenant exposure; the policies must be reviewed together because permissive policies combine with OR semantics.
- No production database setting, function grant, RLS policy, migration, Edge Function, or business row was changed during this review.
- Supabase changelog review found the Dec 21, 2026 `http` extension schema-install change, Dec 2 Storage signed-URL expiry-claim change, and Nov 4 CLI v3 local-by-default behavior. The current web client does not use custom Storage signed URL tokens or a self-hosted extension install workflow; no immediate app change was identified. Do not upgrade CI/CLI to v3 without reviewing its hosted-change confirmation behavior.


## Offline POS storage foundation — mainline port (2026-12-24)

- Rebuilt the isolated IndexedDB storage/outbox foundation, validated sale-envelope utilities, tests, and design notes directly on current `main` commit `d1fef154a3d41ff0a34bb6744e5d63e7bff94d77`.
- This is storage-only groundwork. POS UI, online checkout, Supabase schema/RPCs, Edge Functions, and live business data remain unchanged.
- Offline replay remains disabled: the existing atomic POS RPC recalculates prices from the current catalog and requires a reviewed payload adapter plus explicit price-drift, stock-conflict, permission, and ambiguous-timeout handling.
- User/business/branch-scoped local access is now implemented. Before wiring this into user sessions, add logout/account-switch cleanup, stale-cache controls, storage-quota handling, and real-browser tests. No offline customer or product data is being cached by the current app because these APIs are not wired into UI.
- Do not enable checkout or sync replay until the server contract and staged browser acceptance tests pass.

## POS / workspace switching and viewport-contained layout — merged and deployed (2026-12-24)

- PR #71 merged to `main` as commit `0d47af07a1f8d65b2f4f2546af3266b901c1bfbf`.
- Added a top-level **Switch to POS** action that opens the existing Sales & POS module; **Other Features** returns to the Dashboard and full business navigation.
- The sidebar is mode-aware: POS mode keeps the POS destination focused; workspace mode exposes the existing permitted feature navigation. Existing role-based menu filtering remains in place.
- The signed-in application shell uses the device viewport. The sidebar and main workspace manage their own scrolling; mobile retains its drawer navigation and compact layout.
- Long lists, tables, and feature content may still scroll inside their working area where required; not every report or form is forced to fit on one screen.
- Logout resets the mode so the next account starts in the normal workspace.
- All 7 GitHub Actions checks passed on the final PR head, including build, storage tests, and PostgreSQL integration/regression checks. Main-branch Build run `51487680466` and GitHub Pages Deploy run `51487680531` both completed successfully.
- Existing business modules, data access, authentication, POS checkout logic, and database schema were preserved. No live data or Supabase configuration was modified.
- Physical-device/browser acceptance is still recommended to validate actual screen dimensions and touch behavior.

## Safe offline cache cleanup foundation — merged (2026-12-24)

- PR #72 merged to `main` as commit `b8a2068c5727fa091bd5c2726efad4413b145783`.
- Added a business/user-scoped IndexedDB cleanup primitive for a future logout/account-switch flow.
- Removes only that user's branch snapshots and already server-confirmed (`synced`) local outbox rows for the selected business.
- Preserves every non-synced outbox record, including pending, syncing, conflict, and future unknown states. This prevents silent loss of unconfirmed sales.
- Added IndexedDB tests for user/business isolation, synced cleanup, and preservation of pending/syncing/conflict sales. All 7 GitHub Actions checks passed on the final PR head.
- This helper is not wired into logout or POS UI. Offline checkout/replay remains disabled; session integration requires real-browser testing and explicit pending-sale recovery UX.
- No Supabase schema, RPC, Edge Function, or live business data changes.


## Other Features sidebar scroll fix — merged and deployed (2026-12-24)

- PR #73: https://github.com/assyed159-lab/al-syed-business-suite/pull/73
- Squash-merged to `main` as `39fecb4f1cd23eabf83331a7ce00e06528df46db`.
- Prevented sidebar brand, menu label, and navigation entries from shrinking inside the fixed-height layout; added contained, touch-friendly vertical scrolling for desktop and mobile sidebar layouts.
- All 7 PR CI checks passed. Main-branch Build run `51489463344` and GitHub Pages Deploy run `51489462727` both completed successfully.
- CSS-only change: no navigation permissions, routes, authentication, POS checkout, Supabase schema, or live business data changed.
- Physical-device acceptance is still pending; users should close/reopen the installed PWA or hard-refresh the browser before checking the full menu scroll.


## Verification checkpoint and superseded draft cleanup (2026-12-24)

- PR #74 recorded the sidebar scroll fix milestone; merged to `main` as `fa1c3ecb961e01db68abcaba97f57c2755c79361`. Main Build run `51490533944` and GitHub Pages Deploy run `51490533891` both completed successfully.
- PR #68 (Pakistan business-date voucher expiry) latest head `c20dc9c758f57eedf09160661e736b759238da5f`: all 8 pull-request workflows completed successfully, including the dedicated PostgreSQL 16 migration test. Production function migration remains unapplied and requires explicit owner authorization before rollout.
- PR #67 (Cash Register and Reports staff permissions) latest head `805b073db91b3caea63212887b5e6ace41bc7bda`: all 7 pull-request workflows completed successfully. Production migrations and the matching invitation Edge Function rollout remain gated on coordinated owner authorization and live verification.
- Closed superseded draft PR #29 after confirming its CSV formula-injection helper and tests are already present on `main` in `src/csvExportUtils.js`, `src/Reports.jsx`, and `tests/csvExportUtils.test.js`. No code was removed or changed by closing the duplicate.
- No production Supabase schema, function, Edge Function, account, payment, or business data was changed during this checkpoint.


## Offline POS future-state preservation regression test — merged (2026-12-24)

- PR #76: https://github.com/assyed159-lab/al-syed-business-suite/pull/76
- Squash-merged to `main` as `43e3f519eab655f631b1ae81fd87c44726b5005b`.
- Added an IndexedDB regression test that injects a future/unknown outbox status (`review_required`) and verifies scoped cleanup preserves the entire unconfirmed sale record.
- All 8 GitHub Actions checks passed on the PR head, including the application build and PostgreSQL regression suites.
- The change is test-only. It does not wire cleanup into logout, enable offline checkout/replay, or alter Supabase schema/RPCs, Edge Functions, or live business data.
- Main-branch Build and Pages Deploy checks are running for the merge commit; deployment is not yet confirmed.


## Offline POS future-state recovery listing — merged (2026-12-24)

- PR #78: https://github.com/assyed159-lab/al-syed-business-suite/pull/78; squash-merged as `1530d77e968aae638f4e1b67c89d64fcfca853b4`.
- PR #78 changed the scoped offline outbox count to include every record whose status is not `synced`, including future/unknown states. Its regression test verifies `review_required` remains counted.
- PR #79: https://github.com/assyed159-lab/al-syed-business-suite/pull/79; squash-merged as `fec09eed4ec0f1ccd753e4f578e6a2ffec86a9e3`.
- PR #79 changed the default scoped recovery listing to return every non-synced sale, while preserving explicit status filters. Its regression test verifies `review_required` is visible in the default listing.
- Both PRs passed all 8 required GitHub Actions checks. Main-branch Build and GitHub Pages Deploy both completed successfully for PR #79 merge commit.
- These changes are offline storage helper/count/list behavior only. They do not enable offline checkout, wire recovery into POS/logout, or enable automatic replay. No Supabase schema/RPC, Edge Function, or live business data changed.
- Safe next steps remain: recovery UX, session/logout integration, storage-quota/stale-cache handling, real-browser IndexedDB acceptance, and a reviewed server replay contract before enabling offline sales.


## Offline POS recovery documentation and read-only UI — merged (2026-12-24)

- PR #80 updated this project status record for PRs #78 and #79; merged to `main` as `9c67eb31d0ef00b9847b9ca9997428b36bdc5744`.
- PR #80 passed all 8 GitHub Actions checks. Main Build and GitHub Pages Deploy both completed successfully on the PR #80 merge commit.
- PR #81: https://github.com/assyed159-lab/al-syed-business-suite/pull/81; merged to `main` as `821e5e5f26a59710c2f79ad39e3df18295f6bb02`.
- Added a read-only Pending Offline Sales Recovery panel to POS. It loads non-synced local sales scoped to the active business, selected branch, and signed-in user, and displays customer label, item count, local timestamp, amount, and status.
- The panel does not upload, retry, or delete sales. Offline checkout and automatic replay remain disabled. All 8 GitHub Actions checks passed on the PR #81 head, including storage regression tests, PostgreSQL integration suites, and application build.
- Main-branch Build and GitHub Pages Deploy both completed successfully for PR #81 merge commit.
- No Supabase schema/RPC, Edge Function, account/payment configuration, or live business data changed.


## Offline POS logout cache cleanup — merged (2026-12-24)

- PR #82: https://github.com/assyed159-lab/al-syed-business-suite/pull/82; documentation-only checkpoint merged as `91e8f0ced2ebcfcb9957f1296390180ab65d1c85`.
- PR #82 passed all 8 required GitHub Actions checks. Main Build and GitHub Pages Deploy both completed successfully.
- PR #83: https://github.com/assyed159-lab/al-syed-business-suite/pull/83; merged as `03f145daece233b715032751b132d638ceb5b331`.
- Integrated `clearOfflineUserCache` into the normal logout flow. It removes the current account's cached branch snapshots and already-synced outbox records, while preserving all non-synced sale records, including future/unknown states.
- If IndexedDB cleanup is blocked or unavailable, logout continues and a warning is logged; no unsynced sale is deliberately deleted by the cleanup helper.
- PR #83 passed all 8 GitHub Actions checks, including application build, offline storage regression tests, and PostgreSQL integration workflows.
- Main-branch Build and GitHub Pages Deploy both completed successfully for PR #83 merge commit.
- No Supabase schema/RPC, Edge Function, server replay, offline checkout, or live business data changed.


## Offline POS manual recovery export — PR #85 (2026-12-24)

- PR #85: https://github.com/assyed159-lab/al-syed-business-suite/pull/85; branch `feature/manual-offline-sale-recovery-export`.
- Added a user-initiated JSON download for non-synced offline sales in the currently selected business/branch/user scope.
- Export includes the sale envelope fields required to identify and manually recover the sale, with a format/version marker. It deliberately excludes authentication/session secrets and the internal user ID.
- The POS warns that exported files contain customer and sale details and should be stored securely. The file is generated locally; nothing is uploaded automatically.
- Export rejects empty, synced, malformed, and out-of-scope records. Offline checkout and automatic replay remain disabled.
- Added unit tests for scope validation, content preservation, and exclusion of session secrets.
- PR checks and deployment are pending; do not treat this feature as live until all required checks pass and the merge deployment is verified.
- PR #84 documentation checkpoint merged as `2c002c14cacf40aaf6fb02fc8badb2c173dfb91e`; all 8 checks passed. Main Build and GitHub Pages Deploy both completed successfully.


## Offline recovery export envelope validation — merged and deployed (2026-12-24)

- PR #88: https://github.com/assyed159-lab/al-syed-business-suite/pull/88; squash-merged to `main` as `a891772d10e0eb3853322a93baed021491c9ec38`.
- Rejects empty recovery carts, invalid creation timestamps, invalid schema versions/attempt counts, and unsupported payment methods before generating a manual recovery export.
- Preserves fractional product quantities, supported payment methods (`cash`, `card`, `jazzcash`, `easypaisa`, `other`), and unknown non-synced statuses for forward compatibility.
- All 7 PR CI workflows passed. Main Build run #1492 and GitHub Pages Deploy run #681 both completed successfully for the merge commit.
- This is local export validation and regression coverage only. No sale data is mutated, uploaded, replayed, or deleted; no Supabase schema/RPC, Edge Function, authentication, or production business data changed.
- Offline checkout and automatic replay remain disabled.


## Offline POS architecture re-audit — 2026-12-24

- Re-audited the current `main` POS flow, PWA cache configuration, cached-session behavior, IndexedDB storage primitives, and recovery export.
- IndexedDB branch-snapshot and sales-outbox primitives exist, but the active POS does not yet enqueue offline checkouts, operate from cached snapshots, or replay sales to Supabase.
- POS checkout still requires an online Supabase session and commits through the server-side `commit_pos_sale` RPC. Manual recovery export is available for unconfirmed local records; automatic upload/replay remains disabled.
- Full offline POS is therefore **not ready** and must not be used for real sales during an internet outage.
- Updated architecture, testing sequence, and data-safety requirements are documented in `docs/offline-pos-readiness.md`.
- No live business data, production checkout behavior, Supabase schema, or Edge Function was changed.

## Voucher server-side Pakistan expiry guard — merged and deployed (2026-12-24)

- PR #90: https://github.com/assyed159-lab/al-syed-business-suite/pull/90; merged to `main` as `1961d744fbe1e76052d0c5e5a1b00f053cfcbef8`.
- Updated the atomic `commit_pos_sale` voucher expiry guard to compare against the Pakistan business date, consistent with the frontend correction from PR #98.
- Corrected voucher code whitespace normalization in `src/supabase.js` so spaces and other whitespace are removed as intended.
- PR #90 merge checks passed. Main Build run #51532447679 and GitHub Pages Deploy run #51532447705 both completed successfully.
- No production Supabase migration was applied; the server-side SQL migration remains gated pending live-schema revalidation at rollout and explicit owner authorization. The live checkout RPC has not been modified by this merge alone.

## Staff module permissions — rebased and CI verified, rollout still gated (2026-12-24)

- PR #92: https://github.com/assyed159-lab/al-syed-business-suite/pull/92; branch `feature/consolidated-staff-module-permissions`.
- Rebased/merged latest `main` into the feature branch at `9d6a414d9f6b9bf78d1a1f89ce735c157a7dea89`; branch is now 0 commits behind main.
- Preserved the latest voucher expiry and whitespace-normalization changes while retaining staff permission UI, Cash Register RLS composition, and legacy Sales provisioning compatibility work.
- All 10 reported PR check runs completed successfully, including Build, Voucher Pakistan Expiry PostgreSQL, Inventory Permissions PostgreSQL, Branch Financial Read RLS, Cloud Backup Export, Supplier Payment Backup, Business Settings, Support Tickets, and Cloud Stock Transfers. The inventory permission check appeared twice due to workflow rerun; both completed successfully.
- Read-only live schema checks only. No production migration, invitation Edge Function deployment, staff permission change, or business data modification was applied.
- PR #92 remains open pending coordinated production migration-chain review and explicit owner authorization. Reports page/export UI grants do not yet create a separate backend reports-only data-isolation boundary.


## Dual POS design switch — merged and deployed (2026-12-24)

- PR #103: https://github.com/assyed159-lab/al-syed-business-suite/pull/103; squash-merged to `main` as `4f604ea6d8624034e4b61adfb4ff8c3929258021`.
- Preserved the original POS in `src/SalesClassic.jsx` and added the screenshot-inspired Al Syed navy/gold layout in `src/Sales.jsx`.
- Added a Classic POS / Screenshot POS selector. The choice persists in browser local storage; Screenshot POS is the default for users without a saved choice.
- Both layout choices are disabled while the active cart contains unsaved items, protecting the sale from being discarded during a layout change.
- The screenshot POS keeps the top product/barcode search, customer/cart workspace, product/quantity/price/amount columns, and payment summary.
- PR CI checks passed (8/8); main Build run #51538153719 and GitHub Pages Deploy run #51538153554 both completed successfully.
- No Supabase schema/RPC, Edge Function, authentication, payment, inventory data, or production business records changed.

## POS design selector regression coverage — in progress

- Branch: `test/pos-design-switch-safety`.
- Extracts browser preference read/write and unsaved-cart switch guard into `src/posDesignUtils.js`.
- Adds Node regression tests for default/invalid design values, persistence, inaccessible browser storage, and blocking a switch while a cart is non-empty.
- This follow-up is testability and UI-safety hardening only; not yet merged or deployed.


## POS design selector safety tests — merged and deployed (2026-12-24)

- PR #104: https://github.com/assyed159-lab/al-syed-business-suite/pull/104; squash-merged as `6dae691e98cc6e4417d084b34c4d84147f1a8c73`.
- Extracted POS layout preference handling and unsaved-cart switch guard into `src/posDesignUtils.js`.
- Added regression tests for default/invalid design values, preference persistence, browser storage failures, and blocking layout changes while the cart contains unsaved items.
- All 9 PR checks passed. Main Build run #51538938900 and Deploy run #51538938886 completed successfully.
- UI safety/testability only; no checkout, stock, customer, payment, invoice, Supabase schema, or live business data changes.

## Paid white-label branding — additional isolated security verification

- Draft PR #102 remains unmerged and not deployed. Its migration is not applied to production.
- A disposable PostgreSQL 16 CI test exposed and helped fix an expiry-cleanup issue: the Storage read policy must allow the owning business admin to locate their own expired logo object before deleting it.
- The updated policy remains restricted to the owning business admin and the business-logo folder; upload remains entitlement-gated.
- Re-running the isolated PostgreSQL migration/RLS workflow after the fix. Do not apply this migration to production until the full review and owner authorization are complete.


## POS naming polish — merged and deployed (2026-12-24)

- PR #105 was squash-merged to `main` as `5529bcc4f0268217ecfa42b9f1d5c3253a5bfb75`.
- Replaced the customer-facing label "Screenshot POS" with "Modern POS"; kept "Classic POS" as the original-layout label.
- This is a display-name-only change: stored preference values, default layout, component behavior, cart protection, and checkout logic are unchanged.
- Main Build run #51539878370 and GitHub Pages Deploy run #51539878178 both completed successfully for the merge commit.

## Paid white-label shop branding — latest draft verification (2026-12-24)

- PR #108: `feature/paid-white-label-branding-final`; remains draft and unmerged.
- Latest head `f476f82f133617d5fdee552d7538a9c8946f1f46` passed all 10 reported GitHub Actions checks, including the dedicated PostgreSQL 16 entitlement/RLS/Storage-policy fixture and application build.
- The draft implements business-scoped shop logo upload/change/removal, paid-entitlement gating, Al Syed fallback branding, and Al Syed Group attribution in invoice output.
- The migration has NOT been applied to production. The live Supabase project has not been changed by this work.
- Remaining security/product gates: trusted subscription activation and expiry, server-side image signature validation/re-encoding, real Supabase staging Storage/RLS verification, pre-authentication login branding, and final security review.
- Do not merge or deploy the migration until those gates and owner authorization are complete.


## Fractional inventory and purchase quantity support — merged and deployed (2026-12-24)

- PR #112: https://github.com/assyed159-lab/al-syed-business-suite/pull/112; squash-merged to `main` as `51d73abdaae65a8385958f05e752fbff6187cdc3`.
- Opening stock, manual stock additions, manual adjustments, and purchase quantities accept up to three decimal places, matching the existing database precision. Minimum-stock thresholds remain whole numbers.
- Shared parsing rejects blank, negative, malformed, and over-precision values; regression tests cover valid/invalid values and Inventory/Purchases inputs.
- PR checks and the main Build and GitHub Pages Deploy workflows completed successfully for the merge commit.
- PR #111 was closed as superseded by #112; it was not merged independently.
- UI/validation only: no production schema, inventory quantity, or business data was changed.


## Inventory stock movement CSV formula safety — merged and deployed (2026-12-24)

- PR #113: https://github.com/assyed159-lab/al-syed-business-suite/pull/113; squash-merged to `main` as `46e6360455c48e09fb2316444ed4ebb4513e9e50`.
- Stock movement exports now reuse the existing shared `buildCsv` helper, which neutralizes spreadsheet formula prefixes in untrusted text while preserving numeric values and the existing UTF-8 BOM / CRLF format.
- Added a regression test ensuring Inventory uses the shared formula-safe CSV builder. Existing helper tests cover formula-like cells, embedded quotes, and negative numeric values.
- All 9 PR checks completed successfully before merge. The subsequent main-branch Build and GitHub Pages Deploy both completed successfully on commit `87d89d56e617cc9213cd9366e0bc8cf388690e11`, which includes this change.
- Frontend-only change: no Supabase migration, authentication, payment, or business data was changed.


## Inventory pagination for large shops — merged and deployed (2026-12-24)

- PR #114: https://github.com/assyed159-lab/al-syed-business-suite/pull/114; squash-merged to `main` as `9fcb62322a850f18e7a908926b56360fd2719943`.
- Active branch products and stock movement history now load in sequential pages rather than silently stopping at Supabase's 1,000-row response cap. Products are restored to alphabetical order and movements to newest-first order for existing UI/export behavior.
- Added tests for multi-page retrieval, empty results, invalid page responses, and the Inventory query contract. All 9 PR checks passed, including the full Node test suite and PostgreSQL/RLS regression checks.
- Main-branch Build and Deploy both completed successfully for merge commit `9fcb62322a850f18e7a908926b56360fd2719943`.
- Read-only retrieval change: no production schema, inventory quantities, or business records were changed.


## Complete operational list pagination — merged and deployed (2026-12-24)

- PR #115: https://github.com/assyed159-lab/al-syed-business-suite/pull/115; squash-merged to `main` as `cd661e62417a66bf6227ae0a78ef86a6b97bfe7f`.
- Added paginated reads for business-wide product categories, active branch products, stock movements, POS/Purchases product lists, customers, vouchers, and suppliers. These loaders no longer silently stop at the Supabase 1,000-row response cap.
- Stable ascending `created_at,id` ordering is used while paging; the existing alphabetical/newest-first UI ordering is restored after retrieval.
- Added regression tests for complete multi-page retrieval, empty/invalid pages, and all seven data-loader query contracts. All 9 PR checks passed.
- Main Build and GitHub Pages Deploy both completed successfully for merge commit `cd661e62417a66bf6227ae0a78ef86a6b97bfe7f`.
- Read-only retrieval change: no production schema, RLS, inventory quantities, payments, or business records were changed.

## Complete transaction and accounting history pagination — merged (2026-12-24)

- PR #116: https://github.com/assyed159-lab/al-syed-business-suite/pull/116; squash-merged to `main` as `1d6c50fdadbfcd78889422f17c5d3f45aee67dc1`.
- Removed fixed response limits from Sales, Purchases, Sales Returns, Sales Exchanges, Supplier Payment Events, Customer Store Credits, and Customer Store Credit Transactions.
- Related sale items, sale receipts, store-credit redemptions, return/exchange items, purchase items, and supplier payment allocations are now fetched in bounded batches of 100 parent IDs, with pagination inside every batch.
- Stable `created_at,id` paging order is used and existing newest-first transaction-history ordering is preserved with deterministic tie-breakers.
- Confirmed all required `created_at` and primary-key columns against the live Supabase schema using read-only introspection. No production schema, RLS, payments, stock, or business records were modified.
- All 8 PR checks passed, including the application test/build workflow and PostgreSQL/RLS regression workflows. Main Build run #1636 and GitHub Pages Deploy run #710 both completed successfully for documentation commit `bd84fa5c97d807d00201e9854c5794b45039818e`, which contains the merged code.

## Complete financial, cash-register and stock-transfer history pagination — merged (2026-12-24)

- PR #117: https://github.com/assyed159-lab/al-syed-business-suite/pull/117; squash-merged to `main` as `de8b6202bf564e7e2ce37abfee8fcc5e57e59063`.
- Expenses and cash-ledger history now load all pages for Dashboard, Accounts and Reports, preserving newest-first business-date ordering.
- Cash register request history, daily closing history and business-wide stock transfer history no longer stop at their former 500/100/250-row limits.
- All 8 PR checks passed, including application tests/build and PostgreSQL/RLS regression workflows. Main Build #1640 and GitHub Pages Deploy #713 both completed successfully for documentation commit `2626bbb0c9e98104e8c5bd6c93eea48dd482b7d3`, which contains the merged code.
- Read-only retrieval change: no production schema, RLS, payments, cash balances, stock quantities, or business records were modified.

## Accounts expense-to-ledger reconciliation warning — merged (2026-12-24)

- PR #118: https://github.com/assyed159-lab/al-syed-business-suite/pull/118; squash-merged to `main` as `54b75c57f234a59568217ec6ae1c13fa7f210a28`.
- Accounts now calculates whether each expense has a matching `expense_payment` Money Out entry by source expense ID, event type, direction, and amount. Missing or mismatched evidence is shown as a warning.
- Added unit tests for fully matched, partial, missing, unrelated, reversal, and malformed ledger evidence.
- A read-only production audit found historical sales, purchase and expense records without corresponding receipt/payment/ledger event evidence. Those records were not modified or backfilled, and no payment method or cash movement was inferred.
- All 8 PR checks passed, including the application test/build and PostgreSQL/RLS regression workflows. Main Build #1643 and GitHub Pages Deploy #715 both completed successfully for documentation commit `11db8b2eaf8ff28a171b7ec150996a91a17fafff`, which contains the merged code.
- Read-only Accounts UI/reconciliation change: no production schema, RLS, expense, payment, ledger, or cash-balance data was changed.

## Complete support ticket history pagination — merged (2026-12-24)

- PR #119: https://github.com/assyed159-lab/al-syed-business-suite/pull/119; squash-merged to `main` as `0f42faec423b291029725289d9670ebb6ee3f435`.
- Customer support history and the platform support inbox now load all pages instead of stopping at 50 and 200 tickets.
- Stable `created_at,id` paging preserves newest-first display order. The live support-ticket schema columns were verified read-only.
- All 8 PR checks passed, including application tests/build and PostgreSQL/RLS regression workflows. Main Build #1647 and GitHub Pages Deploy #718 both completed successfully for documentation commit `3f3e1a6a9797225a1b97bd96b6a20bb38f9ffae2`, which contains the merged code.
- Read-only retrieval change only; no support tickets, replies, statuses, RLS policies, or business records were modified.


## Super Admin manual shop registration — production activation remains gated

- Integration PR #13 remains draft and is not merged. Its branch is 615 commits ahead and 117 behind current `main`, with 134 changed files; it must not be merged as a whole.
- The manual registration, device licensing and subscription workflow depends on additional database migrations and privileged Edge Functions that are not present in the live Supabase schema.
- Read-only live checks confirm there are currently no `business_subscriptions`, `business_subscription_payments`, `business_devices`, or `platform_admin_audit_logs` tables, and no Auth account has immutable `app_metadata.platform_admin=true`.
- Do not apply those production migrations, deploy privileged Edge Functions, grant platform-admin access, send owner invitations, or activate subscriptions until the platform owner explicitly approves the exact admin identity and production activation procedure. SMTP/verified sender and Resend secrets also require confirmation.
- The integration code and disposable PostgreSQL tests remain draft-only; no live account, payment, subscription, or business data has been changed.
## Complete Reports cash-ledger history display — merged and deployed (2026-12-24)

- PR #120: https://github.com/assyed159-lab/al-syed-business-suite/pull/120; squash-merged to `main` as `3b1e2d3cb7e14b4238b798a41e692bc17962437a`.
- Removed the Reports UI's hard display caps of 200 cloud cash-ledger entries and 100 reconstructed cash movements. Both lists now reveal 100 rows at a time with visible/total counts and a Load next control.
- The full loaded record sets and report totals remain unchanged; visible-page state resets when branch or reporting period changes.
- Added unit tests for bounded initial pages, successive pages exposing all rows, empty input, and invalid/custom page values. All 8 PR checks passed.
- Main Build #1650 and GitHub Pages Deploy #720 both completed successfully for merge commit `3b1e2d3cb7e14b4238b798a41e692bc17962437a`.
- UI-only rendering change: no financial calculations, cash ledger records, payment methods, balances, Supabase schema, RLS, or production data were modified.
## Complete Inventory stock movement history display — merged and deployed (2026-12-24)

- PR #121: https://github.com/assyed159-lab/al-syed-business-suite/pull/121; squash-merged to `main` as `7099d03ad01c49cbabd10a12de62248e9a9c88ae`.
- Replaced the Inventory Stock Movement History screen's hard 200-row display cap with incremental 200-row pages. Visible/total filtered counts are shown and filters/branch changes reset the displayed page.
- CSV export continues to include every filtered stock movement; movement retrieval, sorting, net-change calculations and stock data are unchanged.
- Added tests for initial bounds, successive expansion, empty/invalid inputs, and zero-row requests. All 8 PR checks passed.
- Main Build #1653 and GitHub Pages Deploy #722 both completed successfully for merge commit `7099d03ad01c49cbabd10a12de62248e9a9c88ae`.
- UI-only change: no stock quantities, movement records, schema, RLS, or production data were modified.

## Customer support ticket display pagination — PR #122 in validation

- PR #122 adds 50-at-a-time ticket history display, visible/total counts and Load older tickets; new ticket submission no longer truncates the in-memory history to 50.
- Server-side ticket retrieval and creation are unchanged. No support tickets or production data are modified.
- Automated checks are pending; this work is not merged or live.
## Complete customer support ticket history display — merged and deployed (2026-12-24)

- PR #122: https://github.com/assyed159-lab/al-syed-business-suite/pull/122; squash-merged to `main` as `69a0c4397c0c3d87e715d5d2cf20d7309dae1ce7`.
- Customer support history now renders 50 tickets at a time with a visible/total count and a Load older tickets control. New ticket submissions no longer truncate the in-memory history.
- Merging newly fetched history preserves a ticket submitted while the initial history request is still in flight and deduplicates by ticket ID.
- Added tests for bounded display pages, older-ticket reachability, invalid inputs and the fetch/create race. All 8 PR checks passed.
- Main Build #1657 and GitHub Pages Deploy #724 both completed successfully for merge commit `69a0c4397c0c3d87e715d5d2cf20d7309dae1ce7`.
- Client-side history display change only: no support tickets, replies, RLS policies, database schema, or production records were modified.
## Multi-business workspace switching — merged; deployment verification in progress (2026-12-24)

- PR #124: https://github.com/assyed159-lab/al-syed-business-suite/pull/124; squash-merged to `main` as `51920288647515797a0248847737bde7ede77a1e`.
- Membership resolution now supports multiple business memberships and multiple group memberships for the same signed-in user. A selected business is accepted only when the user's live `business_members` row matches a `businesses.group_id` and a `business_group_members` row.
- Added a per-user saved active-business selection, `getAvailableBusinessMemberships()` and `switchActiveBusiness()`; the workspace selector appears when an account has multiple authorized shops. Switching clears the previous branch selection and returns to Dashboard so business-scoped data reloads.
- Preserved single-business login and branch-staff assignment checks. Staff accounts with multiple business assignments are listed only when each has an active branch assignment.
- Added unit tests for multiple businesses in one group, multiple groups, invalid saved selections, cross-group mismatch, duplicate rows and invalid role handling. All 8 CI checks passed, including application build and existing PostgreSQL integration/RLS suites.
- Read-only production schema inspection confirmed `business_members` and `business_group_members` use composite unique constraints (`business_id,user_id` and `group_id,user_id`), so the multi-membership design fits the existing schema. No database or RLS changes were made.
- Main Build #1679 completed successfully for the merge commit. The following docs commit `f3919d1c1968c1f7a92d40cdbdfeb64096b3ae7a` also passed Build #1680 and GitHub Pages Deploy #727; the multi-business switcher is included in the deployed `main` application.

## Paid white-label branding — secure mainline candidate remains gated

- PR #123: https://github.com/assyed159-lab/al-syed-business-suite/pull/123 remains draft. Its 9 CI checks passed, including Deno type-check, raster-header tests, migration/Storage PostgreSQL tests and app build.
- The candidate includes paid logo controls in Settings, workspace sidebar and invoice preview/print; authenticated direct Storage INSERT is removed and uploads are routed through a server-side raster decoder/re-encoder.
- No production migration, bucket, Edge Function, secret, entitlement or account change has been applied. Real Supabase staging verification, metadata/profile handling review, secret/origin configuration and owner authorization remain mandatory before production activation.
## Manual Super Admin registration — integration review findings (2026-12-24)

- The old PR #13 remains unsuitable for wholesale merge: it is substantially divergent from current `main` and contains unrelated historical changes. Continue only by porting reviewed pieces into clean branches based on current `main`.
- The existing manual-registration RPC always creates a new business group and the Edge Function rejects an email that already has an account. It therefore cannot reliably add another shop to an existing owner's group/account, despite the multi-business context switcher now being live.
- The existing manual-registration flow accepts only paid `basic`/`pro` plans and requires a positive payment. It does not provide the requested 14-day free-trial registration path.
- Keep the self-registration trigger out of the first manual-onboarding implementation. Preferred initial flow remains Super Admin-created shop + owner invitation; optional owner self-registration is later.
- The current production project still has no designated `app_metadata.platform_admin=true` account, and the verified SMTP / Resend / redirect configuration and secrets remain outstanding. Do not grant platform-admin metadata or deploy billing/device migrations/functions without explicit owner authorization.
- Next integration must support: new invited owners, existing owner accounts with an explicitly selected existing group, 14-day trial (one device), paid plans with recorded offline payment, subscription renewals, and device licensing. Keep schema enforcement and account/payment activation gated until isolated PostgreSQL tests and real staging verification pass.

## 3D navigation depth polish — PR preparation (2026-12-25)

- Added a CSS-only depth treatment to the workspace sidebar and navigation: layered navy lighting, tactile hover depth on desktop, refined active-item highlight, and icon micro-motion.
- Mobile navigation avoids desktop hover movement; reduced-motion preferences disable the added transitions.
- No navigation behavior, permissions, routes, business data, POS, authentication, or database code changed.
- Awaiting CI/build verification in PR before merge and deployment. The overall 3D visual phase remains in progress.


## Mobile dashboard viewport correction — PR validation (2026-12-25)

- Added a mobile-only layout override so the workspace uses natural document scrolling rather than a fixed-height, clipped app shell with a nested scroll container.
- Desktop and POS layouts are unchanged; the mobile sidebar remains fixed/off-canvas as before.
- No React behavior, authentication, Supabase, permissions, or business data changed.
- Awaiting automated build and regression checks in the pull request; not deployed yet.


## POS beep audio unlock — merged and deployed; owner device test pending (2026-12-25)

- PR #180: https://github.com/assyed159-lab/al-syed-business-suite/pull/180; squash-merged to `main` as `d67c63b470b229d8d9683a27709061795f455093`.
- In both Modern and Classic POS, trusted pointer and keyboard events synchronously prime Web Audio. This covers normal product clicks and USB/Bluetooth scanner keyboard input before later scan/add callbacks.
- Successful product additions retain the confirmation beep; invalid barcode and stock-rejected scans remain silent. Event listeners are removed when the POS component unmounts.
- All 9 GitHub Actions workflows for PR head `a96e6a3294f20027be6c9b81a63ee7c9950d427d` passed.
- Main-branch Build run #1820 and GitHub Pages Deploy run #772 both completed successfully for main commit `1a22e7d1140407c39ee5cd6691e93efd7a6b1d4c`, which includes the merged fix and project status update.
- The fix is deployed to https://assyed159-lab.github.io/al-syed-business-suite/. Final audible confirmation on the user's browser/device is still pending.
- Code-only frontend change: no Supabase migration, authentication, payment, financial calculation, inventory quantity, or production business data was changed.


## Laptop camera startup regression — root cause confirmed and correction in PR preparation (2026-12-26)

- Owner reported that the laptop camera now opens briefly and immediately closes; mobile POS and Inventory remain fully working.
- Confirmed root cause in PR #188: html5-qrcode requires its first start(cameraIdOrConfig, ...) argument to be either a camera ID string or a one-key selector object (deviceId or facingMode). The desktop helper incorrectly combined width, height, frameRate, and the selector in that first argument, causing the library to reject camera startup before decoding.
- Corrective implementation separates the one-key camera selector from HD videoConstraints, which are passed through the supported second start() configuration argument. Applied to Modern POS, Classic POS, and Inventory.
- Mobile camera selection, native decoder, audio/beep, and preview paths remain unchanged; mobile receives no desktop video constraints.
- Added regression tests asserting the selector object has exactly one key and HD constraints are separate.
- Frontend-only. No Supabase, authentication, payment, finance, stock, sales, or production business data changes.
- Pending PR CI/build verification, merge/deployment, and owner laptop retest. Do not mark laptop camera issue resolved until the owner confirms both POS and Inventory.


## Mobile POS manual product search — merged and deployed (2026-12-27)

- PR #216: https://github.com/assyed159-lab/al-syed-business-suite/pull/216; squash-merged to `main` as `34429bc759c085eb6d6e68f7babe921a9d073c8d`.
- Added a visible **Add** submit button to the universal manual product-search form in both Modern and Classic POS layouts. Existing barcode/code/SKU/name matching and add-to-cart logic are unchanged; form submission also remains available from the keyboard.
- All 9/9 PR checks passed. Main Build #1994 (run `52239430027`) and GitHub Pages Deploy #818 (run `52239429790`) both completed successfully for the merge commit.
- Live app: https://assyed159-lab.github.io/al-syed-business-suite/.
- Camera scanner behavior was not changed: mobile POS and Inventory camera scanning remain preserved; laptop camera scanning remains intentionally removed per owner request.
- Frontend-only change. No production Supabase schema, authentication, payments, subscriptions, inventory, sales, cash ledger or financial records were changed.


## Development checkpoint — current-main review (2026-12-28)

- Verified current `main` at `1421c3e93b316bc0c42bf0078323659561c19f34`. The latest POS manual-search Add-button fix remains merged and deployed; mobile POS and Inventory scanning remain preserved, while laptop camera scanning remains intentionally disabled per owner decision.
- Rechecked all open pull requests against the current repository state. The active feature candidates remain drafts: #195 POS tax/split tender, #199 paid white-label branding, #200 owner registration/trial, #201 device licensing/payments, #202 additional-shop licensing, #214 Hamdan access/paid-AI safeguards, and #215 separate Store Credit permissions.
- #215 has a green disposable PostgreSQL/CI validation history, but its migration changes SECURITY DEFINER authorization and trusted staff provisioning. It remains draft and is not approved for production rollout. The PR itself states that real isolated Supabase staging and explicit owner authorization are required.
- #195 changes financial checkout/return RPCs and ledger behavior; #199 changes Storage and trusted entitlement handling; #200–#202 change Auth provisioning, subscription/device enforcement and payment approval; #214 changes Edge Function authorization and AI provider cost controls. CI/disposable fixtures alone do not verify real Supabase Auth, RLS, Storage, Edge Function secrets or live financial behavior.
- No production Supabase migration, Edge Function, secret, Auth metadata, subscription, payment, customer credit, stock, sales or financial record was changed during this review. No paid Supabase branch or other paid resource was created.
- Next safe gate: obtain an isolated, no-cost staging environment and verify the sensitive integrations there. Production rollout of financial/security/payment/auth changes still requires explicit owner authorization after review. Do not mark the app ready for live shop testing until these gates and end-to-end acceptance checks are complete.


## Continuation checkpoint — 2026-12-28 (verified deployment and offline POS audit)

- Documentation checkpoint commit `66aee217e8f88716d5b111158d926259e7466b8a` is now fully deployed: main Build #1996 and GitHub Pages Deploy #820 both completed successfully for the exact commit. Live app: https://assyed159-lab.github.io/al-syed-business-suite/.
- Rechecked current open PRs and dependency state. Sensitive feature work remains draft/staging-gated; no PR was merged and no production Supabase or financial state was changed during this continuation.
- Re-audited offline POS source against issue #143. Current `src/Sales.jsx` imports offline recovery listing and verified snapshot helpers, but does not enqueue an offline checkout. Existing `src/offlinePosStorage.js` provides branch/user-scoped snapshots and a durable outbox; `src/offlinePosUtils.js` validates sale envelopes and builds a replay payload with expected unit prices. These primitives are not a complete checkout/reconciliation path.
- Offline POS must remain disabled until there is a verified cloud-derived snapshot lifecycle, complete checkout payload coverage (including discounts, customer, payment and fractional quantities), a server-side idempotent reconciliation RPC, durable success confirmation with sale ID/invoice number, stock-conflict handling, and account/branch/logout/retry recovery tests. Keep the current online checkout path unchanged in the meantime.
- No production data, Supabase migration, Edge Function, secret, payment, inventory, sales, cash ledger, authentication or subscription state was changed. No paid resources were created.


## Continuation checkpoint — 2026-12-28 (Hamdan, Store Credit and subscription CI)

- PR #235 (Hamdan Shah multi-business access and paid-AI safeguards) remains Draft on current-main port. All 10/10 workflows passed on head `8ebc7ef5e16f1fef1ce3e64b8d5a928fdd1977a6`, including Deno type-check, app build and eight regression workflows. Paid AI remains disabled unless the owner explicitly sets `ENABLE_PAID_AI=true` and supplies a server-side provider key; no provider secret, Edge Function deployment or paid call was made.
- PR #215 is closed as superseded, not merged. Its current-main replacement is PR #236, Store Credit permissions, with all 10/10 workflows passed on head `672ee5f31f1df0ec6045241e26545df036402da0`, including dedicated disposable PostgreSQL permission tests #26 and app build #2079. Issue and redemption remain separate staff permissions, both default false; migration and financial RPC changes remain draft/staging-gated.
- PR #234 owner self-registration and one-time 14-day trial remains Draft with 10/10 workflows passed on its current-main head `03564a97a5311d78fb1039813310e45613b6e0ee`.
- PR #237 subscription payments/device licensing is stacked on PR #234 and remains Draft. Its three dedicated checks passed on head `ed8f59ef822e87f0740d2bfc8052b929fad63555`: full Node test/build, Deno check for the trusted payment-review Edge Function, and disposable PostgreSQL migration/RPC tests. It must not merge independently of the owner-registration base.
- Main documentation checkpoint `cc7ab8360e2fd52b9a72600c97fe706871e244d5` Build and Deploy both completed successfully for that exact commit. The later `PROJECT_STATUS.md`-only checkpoint is recorded separately; PR feature branches themselves have not been deployed.
- No production Supabase migration, Auth metadata, Edge Function, Storage policy, secret, payment approval, subscription, customer credit, inventory, sales or financial record was changed. No paid Supabase branch or paid service was created. Real Supabase Auth/RLS/Edge Function integration staging remains unavailable without a no-cost isolated environment; production is not to be used as staging.
- Next sequence: preserve PR #234 as the base, continue reviewing PR #237 for security and entitlement edge cases, then integrate paid-shop branding only after subscription entitlement is stable. Keep POS tax/split tender and Store Credit financial RPCs gated pending isolated verification and explicit owner authorization. Do not mark the suite shop-ready until end-to-end acceptance checks are complete.


## Continuation checkpoint — 2026-12-28 (subscription regression closed; POS port verified)

- PR #237 subscription/device licensing/payment review latest head `278041eaeb6d43e6efd5f36f4162a8a8c9feb027`: all 3/3 dedicated workflows passed — Node tests and production build, trusted payment-review Edge Function Deno check, and PostgreSQL 16 disposable migration/RPC integration tests. The PostgreSQL test initially exposed an invalid test setup (the schema correctly rejected a NULL trial expiry before the function guard could be exercised); the test now simulates a corrupt legacy row only inside the disposable database, restores the constraint, and passes. The migration guard fails closed if trial expiry is absent. PR #237 remains Draft and stacked on PR #234; no merge or production rollout.
- PR #238 is the current-main port for POS tax, split tender and return/exchange tax. All 11/11 workflows passed on head `01709153c32605e5dfc58c6a1625338c84e61a47`, including full app build/regression, dedicated PostgreSQL migration/RPC tests and existing RLS regressions. It remains Draft because financial acceptance and isolated live-Supabase verification are still required.
- PR #199 paid white-label branding is not yet ready to integrate. Its current implementation depends on a separate `business_subscription_entitlements` table, while the new owner/device/payment system uses `business_subscriptions`. Before porting branding, unify the entitlement source and make the white-label flag/date/plan checks derive from the authoritative paid subscription workflow; do not create a parallel entitlement that could drift from payment status. Preserve free/trial Al Syed branding and platform attribution.
- No production schema, Storage bucket, Edge Function, secret, Auth, payment, subscription, credit, stock or financial data was changed. No paid resource was created. Production remains forbidden as staging.
- Next: reconcile branding entitlement with PR #237 on a branch stacked on PR #234/#237 after its tests are stable; then finish Store Credit/financial acceptance and end-to-end shop readiness. Continue preserving mobile barcode scanning and the disabled laptop camera scanner.


- Follow-up deployment verification: documentation checkpoint `161ee601a3c9656c2e87bea891debc898b6269e6` passed main Build run #52258631170 and GitHub Pages Deploy run #52258631271. This was a documentation-only update; it did not deploy feature PRs.
- PR #195 (older POS tax/split tender branch) was closed unmerged as superseded by current-main PR #238. PR #238 is the only active POS tax/split-tender integration review target.


## Continuation checkpoint — 2026-12-28 (paid branding subscription integration)

- Main documentation checkpoint `da3b907cc7911a31db15106f5f8a01cc9d2961a7` Build and GitHub Pages Deploy both passed (runs #52258781454 and #52258781366).
- PR #237 subscription/device licensing latest base `a85264ab03dcfb7f3247555ad9255a53574f1ce3`: 3/3 dedicated workflows passed, including subscription review PostgreSQL integration, client tests/build, and trusted Edge Function Deno check. The review RPC now grants `white_label_enabled` only after trusted payment approval; the flag is stored on `business_subscriptions`.
- PR #239 paid white-label branding is stacked on PR #237 and remains Draft: `https://github.com/assyed159-lab/al-syed-business-suite/pull/239`. All 15/15 workflows passed on head `d934a0d29d4bc57c4444d10d71a6a8f86eafea45`, including full app build/Node tests, branding PostgreSQL RLS and Storage tests, sanitizer Deno check, subscription checks, and eight cross-feature regression workflows.
- Branding now reads the authoritative `business_subscriptions` row in the app and trusted logo Edge Function. Follow-up migration replaces legacy entitlement policies and drops duplicate `business_subscription_entitlements`; free/trial and expired shops fall back to Al Syed branding. Expired business admins may clear the stored logo and clean up only their own logo folder.
- PR #239 remains Draft and is based on PR #237; no merge, production migration, Storage bucket/policy update, Edge Function deployment, secret change, payment approval, or customer data mutation occurred. Real Supabase staging is still required; production must not be used as staging.
- No paid service or Supabase branch was created. Next: complete staged review of the subscription/branding chain, then gated financial acceptance for POS tax/split tender and Store Credit, followed by full shop acceptance. Preserve mobile barcode scanning and disabled laptop camera scanning.

- Superseded PR #199 (standalone white-label entitlement-table implementation) was closed unmerged after PR #239 passed 15/15 checks. PR #239 is now the sole branding integration target and remains stacked on PR #237.



## Continuation checkpoint — 2026-12-28 (latest mainline and feature-gate verification)

- Re-read the current default branch: `main` is `9706ad23946f94d903b493c421ccca3cdc147e0c`. Its Build run #52260367058 and GitHub Pages Deploy run #52260366999 both completed successfully for this exact commit. This confirms the documentation checkpoint is live; it does not mean the feature PRs below are deployed.
- Current open feature candidates remain Draft: #234 owner registration/trial (base for #237); #237 subscription/device licensing and payment review; #239 paid white-label branding stacked on #237; #235 Hamdan Shah access/paid-AI safeguards; #236 Store Credit permissions; #238 POS tax/split tender/return tax; and #217 offline POS reconciliation. The legacy integration-validation drafts #1, #11, #12 and #13 are still open and are not approved integration targets; do not merge them wholesale.
- Latest checked workflow runs: PR #235 has 10/10 successful workflows; #236's prior current-main run was 10/10; #238 has 11/11 successful workflows; #239 has 14 workflow runs returned for its head and all 14 succeeded (the branch's earlier 15/15 summary included a non-workflow check); #237 has 3/3 successful workflows; PR #217 current head `f7fd5308bb5ade59b671e5287fe28b65307d4f4c` has 9/9 successful workflows.
- Offline POS review: PR #217's candidate migration guards cached expected prices under product row locks, rejects offline voucher redemption, and delegates the unchanged payload to the existing atomic `commit_pos_sale` RPC. However, its disposable PostgreSQL fixture defines a modeled test-double for `commit_pos_sale`, not the actual production RPC and complete ordered migration chain. Therefore these tests do not prove full-schema compatibility or actual sale/payment/ledger behavior. Keep offline checkout disabled and the PR Draft until full-chain disposable integration, complete payload/recovery tests, and isolated staging review are complete.
- Deployment policy remains: independently completed, backward-compatible UI/documentation changes may ship after checks; financial, inventory, Auth/RLS, subscription/payment, Storage and Edge Function changes remain isolated-verification and explicit-owner-approval gated. Do not use production as staging and do not create paid resources.
- No feature PR was merged in this checkpoint. No production Supabase migration, Edge Function, secret, Storage policy, Auth metadata, subscription/payment, stock, sale, credit or ledger data was changed. Mobile POS/Inventory scanning remains preserved; laptop camera scanning remains disabled by owner decision.

## Continuation checkpoint — 2026-12-28 (fractional POS return-tax regression)

- PR #238 current-main feature branch received an additional regression test for fractional-quantity partial returns. It exercises uneven 20% / 30% / 50% return splits across sold quantities from 0.25 to 3.00 and tax values from 1 to 41 cents, asserting that cumulative returned tax conserves every original cent.
- Exact tested commit: `3091929c8cc93b6b34e6030534362a94e313183c`. All 11/11 associated GitHub Actions workflows completed successfully, including the POS tax/split-tender unit and PostgreSQL migration/behavior suites, app build, cloud stock transfer, backup, branch-scoped financial RLS, business settings RLS, support-ticket RLS, inventory permissions, voucher expiry, and offline reconciliation regression checks.
- PR #238 remains Draft. Passing CI does not replace full financial acceptance, isolated staging against the complete ordered schema, review of return/exchange ledger effects, and explicit owner approval. No production migration or financial/stock data was changed.
- Laptop camera scanning remains disabled by owner decision; mobile POS and Inventory camera scanning remain preserved. No paid services or resources were created.

## Continuation checkpoint — 2026-12-28 (paid branding business-switch state fix)

- Continued implementation on PR #239 branch `feature/paid-branding-subscription-integration-20261228` instead of repeating prior green checks.
- Fixed a real Settings-page tenant-context bug: when the active business changes, the page now clears the previously displayed shop branding and reloads the new business's entitlement/logo. A monotonically increasing request version prevents a slow response from the previous business overwriting the new business's state.
- Added regression coverage in `tests/paidWhiteLabelBrandingMigration.test.js` for context-change listener registration/cleanup, stale-response suppression, and clearing stale branding. Updated `docs/paid-white-label-branding.md` to record the behavior.
- Implementation commits: `6a637668a788996473b09f2ac6513c2fb8afe2b1` (Settings fix), `29284a5bb257ab90f68046e374c7c53e4277d9b7` (regression test), `4e2999f8b01206f6087e1eba8ebc947f89a63eb1` (feature documentation).
- Dedicated Paid White-Label Branding PostgreSQL workflow run #69 completed successfully. The disposable PostgreSQL migration/tenant-isolation/expired-logo checks, Deno sanitizer type-check, and Node migration/sanitizer contract tests all passed for the branch's regression-test commit. This validates the automated fixture only; real Supabase staging is still required.
- PR #239 remains Draft and subscription/Storage/Edge Function production rollout remains gated on isolated Supabase staging and explicit owner approval. No production data, migration, secret, payment, or paid resource was changed.

## Continuation checkpoint — 2026-12-28 (secure additional-shop retry IDs)

- Continued implementation on PR #237 branch `feature/device-subscriptions-current-owner-onboarding-20261228`.
- Removed the `Math.random()` UUID fallback from `src/AddShop.jsx`. New `src/requestId.js` uses Web Crypto `randomUUID()` or `getRandomValues()` to produce a standards-shaped UUID v4. If cryptographic randomness is unavailable, shop creation now fails closed rather than issuing a weak idempotency key.
- Added regression coverage in `tests/additionalBusinessLicensing.test.js` for the secure fallback, UUID version/variant bits, and absence of `Math.random()` in Add Shop.
- Commits: `667ad857` (secure request ID helper), `20abdf5c` (Add Shop uses helper), `0c5acd9f` (regression test). The latest branch head is `0c5acd9f625f4eb069c81f1ce3324464fa535373`.
- All 3 dedicated workflows completed successfully for the latest head: complete Node test suite + production Vite build (`52263312101`), Edge Function Deno check (`52263312244`), and disposable PostgreSQL subscription/device/payment integration (`52263312154`). The new secure-ID regression test passed with the full suite. This verifies the code against CI fixtures only; production rollout remains gated.
- PR #237 remains Draft and stacked on owner onboarding PR #234. No production migration, Auth account, payment, subscription, secret, or paid resource was changed.

## Continuation checkpoint — 2026-12-28 (platform cash-shop registration implementation)

- Added a dedicated platform-admin "Manual Shop Registration" workspace on PR #237. It is visible only to sessions with immutable `platform_admin === true`.
- Cash registration collects owner name/email, group/shop name, plan, subscription days and device limit; requires explicit cash-received confirmation. The server sends a Supabase Auth invitation so the customer sets their own password. The app never collects or stores customer passwords.
- Added trusted Edge Function actions to invite/provision a cash customer, list registered manual shops, and activate/renew or suspend a manual shop. The Edge Function revalidates the operator's immutable `app_metadata.platform_admin`; service-role keys remain server-side.
- Added migration `202612270007_platform_manual_shop_registration.sql` with a private manual-shop registry and service-role-only RPCs. It creates group/business/owner memberships, Main Branch, PKR settings and an active paid period; license controls can suspend or reactivate with a new duration/device limit. Added a unique case-insensitive owner-email index.
- Added disposable PostgreSQL integration coverage for service-role-only provisioning, owner membership, plan duration/device cap, private registry, suspension and reactivation. Added Node regression coverage and wired migration 007 into the subscription PostgreSQL workflow.
- PR #237 latest implementation head: `df58893c52dd9af4da0bf1990d05f078fb5d52a7`. The latest client build/Node tests, Edge Function Deno check and disposable PostgreSQL workflow have been triggered; results are pending. Do not treat this feature as verified until all three complete.
- PR #237 remains Draft and stacked on PR #234. No production migration, Auth invite, subscription, payment, secret, Edge Function deployment or paid resource was changed. Actual Supabase staging must verify email delivery/redirect and Auth admin API behavior before any live use.

## Continuation checkpoint — 2026-12-28 (manual cash-shop workflow verified in CI)

- PR #237 branch `feature/device-subscriptions-current-owner-onboarding-20261228` now contains the platform-admin cash-shop workflow. Latest feature head: `f9a1742b2a6c72decb2f79310f85345b6df87391`.
- Full client Node suite and production Vite build passed (run #52264921322); trusted subscription Edge Function Deno type-check passed (run #52264921306); ordered disposable PostgreSQL migrations 001–007 and subscription/device/payment/manual-shop integration tests passed (run #52264921339). All 3/3 dedicated workflows are green on the verified feature head.
- The PostgreSQL test verifies service-role-only provisioning, immutable platform-admin authorization, invited customer group/shop owner membership, active paid period/device cap, private registry isolation, and suspend/reactivate behavior with a new period and device limit.
- Manual owner invitation redirect is configurable via `APP_AUTH_REDIRECT_URL`; default is the current GitHub Pages app subpath. Its origin must be included in `APP_ALLOWED_ORIGINS` and the exact URL must be added to Supabase Auth redirect allowlist.
- This is CI fixture verification, not live Supabase Auth email-delivery/staging verification. PR #237 remains Draft and stacked on PR #234. No production migration, Auth invite, secret, Edge Function deployment, payment, subscription, or paid resource was changed. Do not merge or enable this workflow in production until isolated Supabase staging and explicit owner authorization.

## Continuation checkpoint — 2026-12-28 (manual owner invitation acceptance completed)

- Continued PR #237 implementation after identifying that cash-shop invitations had no in-app acceptance/password-setup screen. The invited owner could receive the email but the app did not yet process the Auth callback.
- Added `src/authRedirectUtils.js` to parse supported Supabase Auth callback types and safely surface expired/denied callback errors.
- Updated `src/supabase.js` to validate invitation/recovery access tokens against Supabase Auth, establish the authorized business/device session, clear the URL fragment only after successful session establishment, and set the new password through the authenticated `/auth/v1/user` endpoint. The callback operation is shared while in flight so React Strict Mode cannot consume a one-time invitation twice.
- Updated `src/Login.jsx` with an invitation acceptance screen: email is read-only, owner enters and confirms a new password (8–128 characters), then the app opens the shop session. The app never asks the platform operator to create or store the customer's password.
- Added callback parser and invitation-acceptance regression tests; documented the Auth redirect/password flow and staging requirements in `supabase/README.md`.
- Latest PR #237 feature head: `20c4ef6c55e2104284c3d2675776e1e2f57ffd7d`. Latest dedicated checks passed 3/3: full Node suite (416 tests) and production Vite build (run #52266038999), Edge Function Deno type-check (run #52266038817), and ordered disposable PostgreSQL migrations 001–007 plus subscription/device/manual-shop integration tests (run #52266038866).
- PR #237 remains Draft and stacked on PR #234. CI fixtures do not prove live Supabase Auth invitation email delivery, email-template token format, redirect allowlist, or real customer login; those still require isolated Supabase staging. No production migration, Auth invite, secret, Edge Function deployment, subscription/payment, or paid resource was changed. No feature deployment was made.

## Continuation checkpoint — 2026-12-28 (paid branding tenant-switch race fixed)

- Continued PR #239 and found a second stale-tenant branding race in the App header. The header already listened for `businessContextChanged`, but an in-flight request from the previous shop could finish after the switch and replace the newly selected shop's logo.
- Fixed `src/App.jsx`: clear the prior logo immediately, version each branding request, ignore stale responses, and invalidate outstanding work on effect cleanup. The existing Settings-page business-switch fix remains in place.
- Added an App-header regression test and updated `docs/paid-white-label-branding.md` to cover both Settings and header tenant-context behavior.
- Latest PR #239 head: `e9b7c4406bc9fab4880bf72d4c8d6c6adfed61fe`. All 4 dedicated workflows passed: client Node suite + Vite production build (run #52266405211), subscription/device/manual-shop PostgreSQL chain (run #52266405247), subscription Edge Function Deno check (run #52266405207), and paid-branding PostgreSQL migration/tenant-isolation/expired-logo/sanitizer checks (run #52266413080).
- PR #239 remains Draft and is stacked on PR #237. Automated fixtures do not replace real Supabase Storage/Auth/Edge Function staging, malformed-image testing, or explicit owner authorization. No production migration, Storage bucket/policy, secret, Edge Function deployment, subscription/payment, or paid resource was changed.

## Production Supabase readiness baseline — 2026-12-28 (read-only inspection)

- Read-only inspection confirms the target production project `aislofgcolnmkredddab` is `ACTIVE_HEALTHY`. Its migration history currently ends at `20261224104622`; subscription/device/payment/manual-shop migrations `202612270001–007` and paid-branding migrations are not applied.
- The target project currently has **no Supabase development branches**, so there is no existing isolated Supabase staging environment for real Auth invitation, email template, Storage, or Edge Function integration testing. No branch/project was created because that could incur charges and the project must remain zero-cost.
- Supabase security issues currently report leaked-password protection disabled and 35 authenticated-callable SECURITY DEFINER functions. The advisor list includes legacy `public.create_business(text)`; this matches the previously documented gated revocation migration. These functions need individual authorization review; do not blanket-revoke them because some transactional RPCs intentionally expose guarded authenticated entry points.
- Additional current advisor findings include 5 multiple-permissive-policy warnings, 2 RLS-enabled tables with no policies, 46 unindexed foreign keys, and 22 unused indexes. Treat these as a review backlog, not automatic permission to change production.
- This was read-only inspection only. No SQL, Auth settings, secrets, Storage policies, Edge Functions, production records, subscriptions, or paid resources were changed. Production rollout of PRs #234, #237 and #239 remains blocked on isolated staging and the required owner approvals.

## Follow-up verification — 2026-12-28 (invitation retry safety)

- Added an explicit regression assertion that the Supabase invitation URL fragment is retained until the Auth user is validated and the authorized business/device session has been established. This preserves a valid invitation callback if provisioning is still completing when the owner first opens the email link.
- PR #237 latest head is now `6652cd4e4f2a8f536d8a8c8d8b8ceb7c8e85dba6`. All 3/3 dedicated workflows passed again: full Node suite + production build (run #52267181278), subscription/device/manual-shop PostgreSQL integration (run #52267181277), and trusted Edge Function Deno check (run #52267181275).

## Latest branch pointer — 2026-12-28

- PR #237 is now at `6652cd4e4f2a8f536d8a8c8d8b8ceb7c8e85dba6`; the invitation callback retry-safety assertion and all three dedicated workflows are green on this head. Previous `20c4ef6` CI results remain valid for the underlying invitation implementation and production build.

## Invitation session hardening — 2026-12-28

- A further review found that the first invitation implementation persisted an authenticated app session before the owner set a password. A page refresh could therefore bypass the password-setup screen.
- Hardened PR #237: invite/recovery callback tokens are validated with Auth but remain pending in memory and in the URL fragment; no app session is persisted at that stage. The owner must enter and confirm a password, the client updates the authenticated Auth user, and only then establishes the authorized business/device session. The callback fragment is cleared only after both steps succeed. Signup confirmation still establishes its session normally.
- Added regression coverage proving invitation/recovery callbacks do not call `completeSession` or `saveSession` before password setup, and that password update precedes session establishment. Updated `supabase/README.md` to document the exact order.
- Code verification commit: `31f3f4863ce8d012f8eaf571328534c278da29e4`; 3/3 workflows passed: client Node suite + production Vite build (run #52267681946), ordered subscription/device/manual-shop PostgreSQL integration (run #52267681871), and Edge Function Deno check (run #52267681939). Latest PR #237 branch head after documentation: `fdcf2e456826f94ec93f6aa32c48d9e085f182ed`.
- PR remains Draft; actual email template, Auth invitation token and redirect behavior still require isolated Supabase staging. No production Auth/session setting, database, Edge Function, payment or paid resource was changed.

## Latest owner-onboarding branch verification pointer — 2026-12-28

- PR #237 latest head after the invitation-session hardening documentation update: `fdcf2e456826f94ec93f6aa32c48d9e085f182ed`.
- All 3/3 workflows passed on the code commit immediately before that documentation-only commit: Node suite + production build (run #52267681946), disposable PostgreSQL migrations/integration (run #52267681871), and Edge Function Deno check (run #52267681939). The latest documentation commit was also included in a fresh 3/3 run set: Node/build #52267814642, PostgreSQL #52267814541, Deno #52267814672; all succeeded.

## Production entitlement bypass confirmed — 2026-12-28 (read-only, high priority)

- A direct read-only production query confirms `public.business_subscriptions` and `public.business_subscription_entitlements` do not exist in the live project.
- `authenticated` currently has EXECUTE on `public.create_business(text)`; `anon` does not. The live function is SECURITY DEFINER and its body only checks `auth.uid()` plus a non-empty name before inserting a business and admin membership. It does not require a paid subscription, trial entitlement, or platform-admin approval.
- This means the legacy RPC remains a potential route for any signed-in user to create an unlicensed business while the new subscription entitlement chain is absent. The draft PR #237 migration `202612270006_additional_paid_shop_licensing.sql` explicitly revokes EXECUTE on this legacy function, and the later entitlement migration adds write enforcement, but neither is live.
- Treat subscription activation and commercial shop onboarding as **not production-ready** until the ordered migrations and function revocation are reviewed and applied in a controlled, owner-approved rollout. Do not apply only the revoke or the entitlement chain ad hoc: confirm whether any legacy client still calls the RPC, run the complete staging migration suite, and verify existing shop access before rollout.
- No production data, schema, function privileges, Auth settings, secrets, or paid resources were changed during this inspection.

## Entitlement bypass containment review — 2026-12-28 (read-only production verification + regression coverage)

- Narrowed the generic Supabase advisor warning: the 35 authenticated-callable `SECURITY DEFINER` functions reviewed all contain an `auth.uid()` check. Most transactional functions also enforce branch/module permissions, and the group-management functions check group ownership. The advisor count alone is not evidence that all 35 are exploitable.
- Confirmed the specific exception: `create_business(text)` accepts any authenticated user and lacks group ownership, business membership, or subscription entitlement checks. The current main client does not call the legacy RPC.
- Confirmed the legacy RPC cannot currently be bypassed by a direct REST insert into `businesses`: RLS is enabled and authenticated has no INSERT privilege on `businesses`, `business_members`, `business_groups`, or `business_group_members`. Branch and business-settings inserts are separately RLS-gated to an existing business admin. No direct-insert route to create a new shop was found in this check.
- Strengthened PR #237 PostgreSQL integration tests to assert the legacy RPC is not executable by authenticated/anon and that authenticated clients cannot directly insert business, business-membership, or business-group rows. Added matching Node contract assertions and checked the current client has no call to `/rpc/create_business`.
- These checks are still draft-branch regression coverage; the live project has not received migrations or permission changes. Leaked-password protection remains disabled and needs owner-approved Auth configuration remediation. No production data, schema, grants, Auth settings, Edge Functions, secrets, or paid resources were changed.

## RLS no-policy warnings triage — 2026-12-28

- Inspected the two production public tables currently reported as RLS-enabled with no policies: `business_transaction_requests` and `supplier_payments`.
- Both have RLS enabled and no SELECT/INSERT privileges for anon, authenticated, or service_role. Table comments identify `business_transaction_requests` as an internal idempotency registry for atomic POS/purchase RPCs, and `supplier_payments` as a legacy unallocated table whose client access is revoked; current supplier payments use `supplier_payment_events` and `supplier_payment_allocations` through secure RPCs.
- These two advisor warnings are currently fail-closed/inaccessible through API roles, not evidence of an exposed table. Do not add broad RLS policies just to silence the advisor. Preserve the private idempotency registry and legacy payment table lockdown.

## Latest paid-onboarding regression verification — 2026-12-28

- PR #237 latest head: `095871302b55dcdc157583ed51fa1117b1f3646e`.
- Added integration assertions that authenticated/anon cannot execute the legacy unmetered `create_business(text)` RPC and authenticated clients cannot bypass licensed onboarding through direct INSERT into `businesses`, `business_members`, or `business_groups`. Added Node contract checks that the client does not call the legacy RPC and that the PostgreSQL fixture contains those direct-insert guards.
- All 3/3 workflows passed on the latest head: client Node suite + production Vite build (run #52268815770), ordered disposable PostgreSQL migrations 001–007 and owner/device/payment/manual-shop/additional-shop integration (run #52268815914), and trusted Edge Function Deno type-check (run #52268815841).
- PR #237 remains Draft. Production migrations, Auth settings, Edge Function deployment and payment activation remain gated on isolated staging and owner approval. No production configuration or data was changed.

## Cash Register RLS overlap verification — 2026-12-28 (production read-only)

- Investigated the four SELECT policies on `cash_register_transactions`. Production has two PERMISSIVE policies (general branch view and explicit Cash Register module view) and two RESTRICTIVE policies. The restrictive policies require `cash_register.view`; one additionally constrains to branch view or module view. Because restrictive policies are ANDed with the permissive OR set, the general branch-view permissive policy does **not** bypass the explicit Cash Register module permission.
- The overlapping policy set is confusing and worth a future carefully tested consolidation, but this inspection did not establish an access-control bypass. Do not remove either restrictive policy or simplify the set without a disposable PostgreSQL test for admin, branch-view-only staff, module-view staff, and unrelated-branch users.
- This corrects the preliminary concern noted during investigation: no production permission change was made.

## Cash Register module-permission regression guard — 2026-12-28

- Added `tests/cashRegisterModuleRls.test.js` to the default branch. It asserts the deployed policy migration retains the explicit RESTRICTIVE `cash_register.view` gate, the matching module-based permissive path, and the branch/module restrictive condition. A four-case truth table verifies branch-view-only staff cannot read cash-register records without the module permission.
- The test is contract coverage for the verified production policy structure; it does not alter any RLS policy or grant.
- Test commit `23ea00a095255ce62deea578ae10e7e45ccf5461`: main build run #52269340645 succeeded and GitHub Pages deployment run #52269340682 succeeded.

## Live rollout gate — Supabase staging cost and migration state — 2026-12-28

- Rechecked the live Supabase project `aislofgcolnmkredddab`: status `ACTIVE_HEALTHY`, Postgres 17.12, region `ap-south-1`.
- Supabase reports **no existing development branches**. A new branch quote is **US$0.01344/hour**. It was not created because the project requirement remains zero additional cost and no explicit approval was given for this charge.
- The second project in the organization, `Abu Nawaz Electronics`, is `INACTIVE`; it was not restored or repurposed as staging because it may contain unrelated customer data and restoration may incur usage.
- Live migration history currently ends at `20261224104622` (`consolidated_staff_module_permissions`). Owner self-registration/trial, device licensing, subscription payments, and manual shop registration migrations are not present in production.
- Supabase Auth leaked-password protection is disabled. Current Supabase documentation says this protection is available on Pro plan and above; it has not been enabled or plan-upgraded.
- User explicitly requested live deployment, but no production schema/Auth/Edge Function changes have been made yet. PR #237 remains Draft pending an isolated staging run and an approved zero-cost route or explicit approval for the quoted staging charge. Do not apply migrations directly to the live database as a substitute for staging.
- No new project/branch, paid service, production migration, Auth configuration, Edge Function, payment, or business data was changed in this review.

## POS split-tender cash validation hardening — 2026-12-28

- Updated PR #238 shared POS tender calculation to reject negative, NaN, and infinite physical cash-received values instead of silently normalizing invalid cash to zero.
- Added direct utility regression coverage for all four invalid numeric cases.
- PR #238 head `a0853337b7dd2ac717a4cfaf57d859c71195ad43`: all 12 required GitHub checks passed, including the production Vite build, POS tax/split-tender unit suite, disposable PostgreSQL tax/return/exchange integration, branch financial-read RLS, inventory permissions, stock transfers, offline POS reconciliation, supplier payment backup, cloud backup export, business settings, support tickets, and voucher expiry.
- This is a financial/stock-sensitive change and remains in draft PR #238. The isolated PostgreSQL and automated suites pass, but no production database migration or financial checkout code has been deployed. Production rollout remains gated on explicit owner authorization after the user-facing acceptance review.
- No paid resources or production Supabase objects were created or modified.

## Manual shop platform-admin authorization regression coverage — 2026-12-28

- Strengthened PR #237's disposable PostgreSQL integration test for manual cash-sale shop registration.
- The test now verifies both manual-shop provisioning and manual-license activation/suspension are executable by service_role only, and that a service-role request naming a non-platform-admin user is rejected by the immutable `raw_app_meta_data.platform_admin` check.
- PR #237 head `7c73396f8d7a2f93b97efae4a0224f15430db0a1`: all 3/3 checks passed — full Node suite + Vite build, trusted Edge Function Deno type check, and ordered PostgreSQL migrations 001–007 with subscription/device/manual-shop integration tests.
- These are automated security regression tests only. The production Supabase database, Auth configuration, service secrets, Edge Functions, subscriptions and shop data were not changed. Manual shop registration remains draft pending the production rollout gate.
- All work used existing GitHub Actions and the existing free project; no paid branch, compute upgrade or subscription was created.

## Tenant-safe invoice branding and store-credit branch isolation — 2026-12-28

- PR #239: fixed a real invoice branding race. Invoice logo loading now clears immediately on business context change, listens for `businessContextChanged`, and ignores stale asynchronous responses after a newer tenant request or component cleanup. Added regression contract coverage.
- PR #239 head `38fbf55a22411bb6723c0bcc21e8f3fdb8749922`: all 4/4 required checks passed — app Node suite + Vite build, trusted subscription Edge Function Deno check, disposable subscription/device/manual-shop PostgreSQL integration, and paid white-label Storage/RLS PostgreSQL + sanitizer Deno/contract tests.
- PR #236: expanded Customer Store Credit PostgreSQL coverage to reject permissions attached to another business or an inactive branch, and corrected the workflow push trigger to the current feature branch. Dedicated store-credit PostgreSQL test passed; all 12/12 required PR checks are green.
- PR #237 latest reviewed head `7c73396f8d7a2f93b97efae4a0224f15430db0a1`: all 3/3 client build/Node, Edge Function Deno, and disposable PostgreSQL subscription/device/manual-shop checks passed.
- These remain draft, security/financial/entitlement-sensitive changes. No PR was merged and no production migrations, Auth configuration, Edge Functions, Storage policies/bucket, payment state, or business data were changed. Do not describe these features as live until approved and safely rolled out.
- The default branch remains live through GitHub Pages. All new PostgreSQL validation used ephemeral GitHub Actions service containers; no paid Supabase branch or additional service was created.

## Hamdan Shah server-side AI context privacy hardening — 2026-12-28

- PR #235 now isolates the Edge Function's dashboard-context sanitizer in `supabase/functions/business-agent/context.js`.
- Added server-side tests proving that only six bounded numeric dashboard values, PKR currency, and a short branch label are retained; customer names, phone numbers, invoice lines, access tokens, and arbitrary fields are excluded. Invalid, negative, non-finite, and oversized values are normalized/clamped.
- The first Deno run exposed a TypeScript inference issue after extraction; fixed the context variable's explicit record type and reran the workflow.
- PR #235 head `25af91bd18d6a11c971c1ec4d7fd9fdbf1e9f1a4`: all 11/11 checks passed, including Business Agent Deno type-check, complete Node tests + Vite build, and eight existing regression workflows.
- Hamdan Shah basic mode remains free. Paid AI still requires the exact server-side `ENABLE_PAID_AI=true` opt-in plus a configured provider key; neither was enabled. No AI provider calls, paid usage, secrets, or Edge Function deployment occurred.
- PR #235 remains Draft pending owner approval and a safe production Edge Function rollout. No production database or business data changed.

## Paid branding tenant-switch action safety — 2026-12-28

- Further hardened PR #239 Settings logo upload and removal handlers. Each operation captures the active business ID before starting and discards its result/error message if the operator switches to a different business before the request completes. This prevents a late response from the previous shop from changing the newly selected shop's Settings UI.
- Added regression coverage for both upload and removal stale-result paths.
- PR #239 latest head `4ed4d06fb50ec7326bf2e9349fa436d93a410edf`: all 4/4 required checks passed — full Node test suite + Vite build, subscription/device/manual-shop PostgreSQL integration, trusted subscription-review Edge Function Deno check, and paid white-label Storage/RLS PostgreSQL + image-sanitizer checks.
- PR #239 is still stacked on PR #237 and remains Draft. No production migration, Storage bucket/policy, Edge Function, subscription, payment, Auth, or business data was changed. Do not merge it independently of its subscription base or claim paid branding is live.
- PR #240 — branch-scoped staff Voucher permissions: https://github.com/assyed159-lab/al-syed-business-suite/pull/240. Draft current-main PR head `15a0c853104a9aa64b43fd1a32ea0af4329aee9f`; **13/13 check runs passed** on this exact head, including full Node suite (381 tests) + Vite builds, disposable PostgreSQL migration/RLS/RPC tests, staff invitation Edge Function Deno type-check, and existing branch-financial, voucher expiry, supplier-payment backup, support-ticket, business-settings, stock-transfer, offline reconciliation and cloud-backup regressions. Implements vouchers.view/create/edit/delete/redeem in staff provisioning, invitation parsing, Staff Management UI, app navigation and Vouchers screen; server RLS controls reads/writes and commit_pos_sale requires vouchers.redeem. Still Draft; no production migration, voucher data, Auth invite, or live RLS change. Do not merge/deploy without isolated production-schema review and explicit owner approval.
- PR #241 — customer financial visibility: https://github.com/assyed159-lab/al-syed-business-suite/pull/241. Draft stacked on PR #236; latest head `606e701cb4881f6f2f3671e02e98362fa925cde2`. **3/3 dedicated workflows passed**: full Node suite **384/384**, Vite production + PWA builds, disposable PostgreSQL migration/RLS tests (legacy branch view denied access to customer store-credit balances and transaction history; explicit `customers.view_financials` grant restores scoped reads), and staff invitation Deno type-check. Staff UI defaults this action off; Customer Management hides financial metrics/history and exports profile-only CSV without it. Still Draft and dependent on PR #236; no production RLS or customer financial data changed.
- PostgreSQL validation ran in disposable GitHub Actions service containers. No Supabase staging branch, paid compute, or new subscription was created.

## POS split-tender input validation hardening — 2026-12-28

- PR #238: hardened `calculateSplitTender` so invoice totals, each tender allocation, and physical cash received must be finite, non-negative/positive as appropriate, and within the supported PKR amount limit (Rs. 999,999,999,999). Invalid, infinite, negative, and oversized values now fail closed instead of being silently normalized by the generic money-rounding helper.
- Added regression coverage for malformed and oversized invoice totals, payment allocations, and physical cash received.
- PR #238 latest head `e789883f373bc23bb67bdf3a1860bbf155e03811`: all 12/12 GitHub check runs passed on this exact head, including dedicated POS tax/split-tender tests, full Node regression suite + Vite build, PostgreSQL migration integration (real checkout/return/exchange RPC bodies in disposable PostgreSQL), business settings RLS, stock transfer, branch-scoped financial reads, backup export, inventory permissions, voucher expiry, offline POS reconciliation, supplier-payment backup, and support-ticket RLS.
- PR #238 remains Draft. It contains financial/checkout/return tax logic and database migration changes, so passing automated checks does not authorize production merge/deployment. No live Supabase schema, stock, sales, payment, or business data changed.
- All database checks ran in ephemeral GitHub Actions PostgreSQL containers. No paid Supabase branch, paid compute, or additional service was created.


## Continuation checkpoint — current-main onboarding/voucher stack verification (2026-12-29)

- Rechecked latest `main`: `a5bb417516f132c76aa9c515b718ad22fd0da69d`. The previous stale PR #234/#237 stack has newer current-main ports; do not resume or merge the stale originals.
- PR #245 (owner self-registration + 14-day trial) is the current-main port. Exact current PR head `dacb083a06851c4204ee8c0643c85dc3b1c4e630`; its 10 pull-request workflows all completed successfully. It is 10 commits ahead / 1 behind main; the only behind commit is the latest documentation checkpoint. GitHub currently reports mergeable=false, so do not merge until branch synchronization and mergeability are rechecked.
- PR #246 (branch-scoped staff voucher permissions) is the current-main port. Exact current PR head `0f3ce49f16083a5fcb3cdedbbbf42f1909c1cccd`; all 10 pull-request workflows passed, including full build, voucher/inventory PostgreSQL integration and staff-invitation Deno type-check. It is 18 commits ahead / 1 behind main and currently mergeable=false; preserve the newer main documentation commit before integration.
- PR #247 stacks owner onboarding on PR #246. Exact current head `318a0a88a0aac015ebcc8f5d1b4c3c23cf5aad38` is a documentation-only commit after tested code head `107871496050ac40fc2fbe2d482af5dbcbfd2680`. Push-triggered Owner Registration PostgreSQL and application Build workflows both passed on the exact current head `318a0a88a0aac015ebcc8f5d1b4c3c23cf5aad38`. PR #247 is mergeable against its stacked base, but must not merge before #246 is safely synchronized/integrated.
- No PR was merged, no production Supabase/Auth/Edge Function/migration or customer data was changed, and no paid service/resource was created. Owner signup and staff voucher permission migrations remain staging- and owner-approval-gated.


## Offline POS replay identity-switch guard — 2026-12-29

- Started a current-main isolated fix for a race in the dormant offline outbox replay runner. Previously it checked the active business/branch/user before changing a row to `syncing`, but did not recheck after the asynchronous IndexedDB status write and immediately before network submission.
- Added a second identity/online-context validation immediately before `commitSale`. If the operator switches business, branch, or user during the local status update, the runner restores that original scoped row to `pending`, records a pause reason, stops the batch, and does not submit the sale.
- Added a regression test simulating a business switch during the `syncing` write; it asserts zero network submissions and a safe return to pending.
- Branch: `fix/offline-pos-identity-switch-before-replay-20261229`; changes are isolated from the subscription/owner PR stack. CI must pass on the exact PR head before considering this fix complete.
- This is a client-side safety fix only. The runner remains unwired; offline checkout stays disabled pending full-schema reconciliation validation and owner approval. No production database, stock, sales, payment, Auth, or paid resource changed.

## Live Supabase read-only migration and authorization preflight — 2026-12-29

- Confirmed current main application deployment remains healthy: main Build #2239 and Pages Deploy #939 both completed successfully on 52a9e92288aeecfbdbb3a898bbc6b4eb1af320b9.
- Read-only Supabase inspection only; no SQL writes, migrations, grants, policies, functions, customer data, stock, sales, or payments were changed.
- Repository contains 76 SQL migration files. Supabase migration history currently reports 51 entries. Exact normalized filename/name comparison leaves 30 repository migration filenames without an exact migration-history name match and 5 history names without an exact matching repository filename. This does not prove those SQL changes are absent: the live database has 35 public tables, including branches, cash/transaction ledgers, vouchers, customer store credit, returns/exchanges, stock transfers, and support tickets. Treat migration history as non-reconciled; never replay files solely because their filenames are absent.
- Live read-only function inspection reconfirmed production authorization blockers:
  1. public.create_business(text) is SECURITY DEFINER and executable by authenticated; its body checks only an authenticated user and non-empty business name. It has no server-side subscription/trial/tenant quota or platform-admin gate. Keep self-registration/entitlement changes unmerged until this is fixed and safely staged.
  2. public.issue_customer_store_credit(uuid, uuid, jsonb) and public.redeem_customer_store_credit(uuid, uuid, jsonb) are SECURITY DEFINER and currently authorize with generic has_branch_access(..., 'create'); they do not enforce the separate customer issue/redeem module grants. PR #243 contains the intended permission separation but remains Draft and is not deployed.
  3. Live commit_pos_sale still compares voucher expiry against current_date. The Pakistan-time correction in 202612240001_voucher_pakistan_expiry.sql is not represented by an exact matching applied migration-history name and must be independently verified before rollout.
- Current production function ACLs were inspected read-only; no production changes were made. The prior unmetered business-creation and store-credit permission findings are therefore confirmed, not hypothetical.
- Next safe step: construct a disposable baseline from the actual existing schema (not a blank Supabase bootstrap), reconcile each migration's intended effect against live catalog state and migration history, then run the complete ordered chain in ephemeral PostgreSQL. Until that exists, no production migration replay or security-sensitive PR merge.
- No paid Supabase branch, compute, subscription, or other paid resource was created.

## Live branch-data preflight and owner-registration migration review — 2026-12-29

- Ran the repository's branch-coverage preflight as read-only aggregate SQL against the connected Supabase project. Products (3), sales (12), purchases (3), customers (2), expenses (3), suppliers (4), and cash-register transactions (0) all had zero missing branch IDs and zero invalid branch/business ownership pairs.
- Live branch_memberships currently contains zero rows. No staff branch assignment data exists in this project yet; staff permission behavior still needs staged end-to-end verification before inviting shop staff.
- Reviewed PR #245's owner-registration migration directly. It provisions a confirmed signup's group, first business, memberships, default branch, PKR settings, and 14-day trial, but it does not replace or revoke the legacy SECURITY DEFINER public.create_business(text) RPC. Therefore PR #245's current migration alone does not close the separately confirmed legacy business-creation entitlement gap.
- PR #243's customer action migration remains the planned path for issue/redeem permission enforcement, but production functions still use generic branch create permission until that migration is safely staged and explicitly approved.
- The read-only preflight confirms current branch data is internally consistent for the seven checked parent tables; this is necessary but not sufficient for a migration rollout. No production changes were made.
- Main documentation checkpoint commit c1a2535dc6da89db18f65441fbe96b7c32270fb1 passed Build #2240 and Pages Deploy #940. The live app remains deployed from main.

## Legacy business-creation RPC security proposal — 2026-12-29

- Opened Draft PR #252: https://github.com/assyed159-lab/al-syed-business-suite/pull/252 on branch security/revoke-unmetered-business-create-rpc-20261229.
- Proposed migration revokes EXECUTE on public.create_business(text) from PUBLIC, anon, and authenticated, retaining service_role access only. Current frontend source inspection found no call to this legacy RPC; confirmed-email owner registration is the intended first-business flow.
- Added isolated PostgreSQL fixture/integration test to prove anon/authenticated denial, service_role retention, and no unauthorized business creation; added Node regression test and a dedicated GitHub Actions workflow.
- PR #252 is mergeable but remains Draft. At this checkpoint the dedicated PostgreSQL workflow and full build/regression workflows were still running; do not treat them as passed until exact-head conclusions are confirmed.
- No production ACL, RPC, database, Auth, subscription, business, stock, customer, or payment changes were made. Before rollout, confirm no external legacy client depends on the RPC, complete staged schema verification, and obtain explicit owner approval.
- Main documentation update follows; all changes remain zero-cost and use existing GitHub/Supabase resources only.

## Legacy business-creation RPC containment verification — 2026-12-29

- PR #252 exact proposed code head a0047aad4889f44b4e2525fa6f3975c1682966de passed all 10 distinct workflows: dedicated PostgreSQL ACL integration, full Node/Vite/PWA build, inventory permission PostgreSQL, cloud stock transfer, cloud backup export, support-ticket RLS, branch-scoped financial RLS, business-settings RLS, voucher Pakistan expiry, and offline POS reconciliation. A duplicate push/PR execution of the dedicated ACL workflow also passed.
- Dedicated PostgreSQL test proves anon and authenticated lack EXECUTE on public.create_business(text), service_role retains server-side EXECUTE, authenticated execution is denied, and no unauthorized business row is created.
- PR #252 remains Draft and mergeable. No migration or ACL change has been applied to live Supabase. External legacy callers still need confirmation, and full schema/history reconciliation plus explicit owner approval remain required before production rollout.
- Main documentation commit c02e199aed63f058012614209b8a377987387972 passed Build #2243 and Pages Deploy #942. The live app remains available; this was a documentation-only main-branch update.
- No production Auth, business, subscription, stock, customer, payment, or database records changed. No paid resources used.

## Draft security and staff-permission work synchronized — 2026-12-29

- PR #252 (legacy unmetered business creation RPC ACL containment) exact synchronized code head 0bfa7fbca27849c6167fe718164a0384292df4dd passed 10/10 distinct workflows, including the dedicated disposable PostgreSQL ACL test and full app build. It remains Draft; no production ACL change was applied.
- PR #243 (Customer Store Credit issue/redeem permissions and Customer Financial Visibility) was synchronized with latest main without overwriting the newer offline POS changes. Exact head 929bc2e8faef660fca40a0645eb62f1432b8395d passed all 11 distinct workflows: full Node/Vite/PWA build, Customer Store Credit PostgreSQL, Customer Financial Visibility Deno, voucher expiry, cloud stock transfer, cloud backup, support-ticket RLS, offline POS reconciliation, inventory permissions, branch financial RLS and business-settings RLS. It remains Draft; its RLS/RPC/column grants have not been deployed.
- PR #245 (owner self-registration and 14-day trial) was synchronized with latest main. Exact head 08ff6d0c554d4f58d5aa94608706f7bb8f4b40aa passed 10/10 distinct workflows, including owner-registration PostgreSQL and full build. It remains Draft; Auth trigger, subscriptions and trial provisioning have not been deployed.
- PR #246 (staff voucher module permissions) was synchronized with latest main. Exact head d5c4a8743ca5851e7b9ebcde4e30e6947128ced5 passed 10/10 distinct workflows, including PostgreSQL permission/RLS integration, staff-invitation Deno and full build. It remains Draft; staff voucher RLS/RPC migration has not been deployed.
- PR #247 remains stacked on PR #246. It was rebased onto the updated voucher branch and its owner-registration/build workflows were corrected to run for the stacked base branch; exact current head 2a5651edb6b2ee43b489d9331222cf7ea50372e9 has new checks queued. Do not treat earlier stack checks as verification of this current head.
- All synchronized work is still draft-only. No live Supabase migrations, RLS policies, Auth triggers, ACLs, customer balances, stock, sales, subscriptions, payment settings, or business data were changed. No paid resources were created.
- Next: finish PR #247 exact-head checks, keep the full 76-file migration chain gated until a true existing-schema disposable baseline can be constructed, and obtain owner approval before any production security or subscription rollout.

## Expanded legacy tenant-creation security audit — 2026-12-29

- Supabase project security/performance/health checks completed. The linter reports 35 SECURITY DEFINER functions callable by authenticated. These must not be bulk-revoked: transactional RPCs and group-manager operations contain separate authorization logic. Read-only definition review found public.add_group_manager(text/uuid) checks is_group_owner before granting manager membership, while public.create_business(text) and public.create_business_group(text) create tenant resources without subscription/trial entitlement checks.
- GitHub code search plus current frontend source inspection found no call sites for either legacy create_business or create_business_group RPC. Owner signup uses the confirmed-email provision_new_business_owner() trigger instead.
- Expanded Draft PR #252 now revokes EXECUTE from PUBLIC, anon, and authenticated on both legacy tenant-creation RPCs and retains service_role only. Its exact code head 54b06ee9d185801566b51a7adbdf74c06345e57c passed 10/10 distinct workflows, including PostgreSQL ACL integration verifying denial for both functions, service_role retention, and no unauthorized business/group row creation; full app build also passed.
- PR #252 remains Draft; no live ACL/RPC change was applied. External legacy client dependency review, full schema/history reconciliation, staged rollout, and explicit owner approval remain required.
- Supabase Auth leaked-password protection is currently disabled (security warning). Enablement is an Auth project setting and remains a separate owner-approved configuration task; it was not changed. Linter also reports multiple permissive SELECT policies, 46 unindexed foreign keys and 2 RLS-enabled tables without policies. Review these individually; do not bulk-change policies/indexes without checking application/RPC access paths.
- PR #243 latest synchronized head fbdf91341a83b673c9e4706ee5adeaf2c6a85e28 passed all 11 distinct workflows. PR #245 latest head a936974efddf9c085b1186eba78faa679f0b18bf passed 10/10. PR #246 latest head 91b61e167c1ab590a38b803f1272bc303eb5f536 passed 10/10. Stacked PR #247 latest head 6583d672f325d73fdcf2e0c00068d2ce1d148dc3 passed its owner-registration PostgreSQL and full build checks. All remain Draft and unmerged.
- No production schema, Auth setting, ACL, RLS policy, business/customer/stock/sales/subscription/payment data or Edge Function was changed. No paid resources were created.

## Follow-up live Supabase audit — 2026-12-29

- PR #252 expanded legacy tenant-creation RPC ACL fix exact head f451fff15797fa8210a57797b240658011e3209c completed 10/10 distinct workflows, including the expanded PostgreSQL ACL test and full app build. It remains Draft; no live ACL change applied.
- Investigated both Supabase linter findings for RLS-enabled tables without policies. `public.business_transaction_requests` is an internal idempotency registry: migration `202612190006_business_transaction_idempotency.sql` explicitly revokes all browser-role table privileges and documents RPC-only access. `public.supplier_payments` is a legacy unallocated table: migration `202612210031_restrict_direct_transaction_table_writes.sql` explicitly revokes all browser access; current supplier payment events/allocations use secure RPCs, while legacy backup export is through an authenticated business-admin-checked RPC. Live catalog confirms anon/authenticated have no direct SELECT/INSERT/UPDATE/DELETE grants on either table. No policies should be added; deny-all is intentional.
- The Auth leaked-password protection warning remains open. It requires an Auth security configuration change and was not changed; keep it owner-approved and do not risk login behavior without an approved rollout.
- Rechecked migration history: repository has 76 SQL migration files; live Supabase history has 51 entries. Exact/normalized filename comparison still leaves 37 repository filenames unmatched and 12 history names without an exact matching repository filename. These are naming/version/history discrepancies, not proof that SQL is absent or safe to replay. Do not bulk-replay or reset production migrations; build a faithful disposable baseline and reconcile catalog state first.
- Security advisor currently reports 35 authenticated-callable SECURITY DEFINER functions. This is not a blanket revoke list: many are intended atomic transaction RPCs and authorization helpers. Continue function-by-function review; legacy tenant-creation RPCs are the specific identified unmetered paths and are covered by Draft PR #252.
- No production schema, grants, policies, Auth settings, business/customer/stock/sales/payment/subscription data or Edge Functions changed. No paid resources were created.

## Cash Register RPC security review and live docs deployment — 2026-12-29

- Read-only review of live `create_cash_register_request`, `review_cash_register_request`, `create_cash_opening_balance`, and `close_cash_register_day` found explicit server-side permission checks: cash requests require branch-scoped `cash_register.request_cash_in/request_cash_out`; review requires branch-scoped approve/reject; opening balance and daily closing require business-admin checks plus branch access. The shared `has_branch_module_access` helper verifies active branch, active membership and explicit module/action grants, with business-admin bypass. No cash RPC grants or data were changed.
- Confirmed the two RLS-enabled/no-policy tables are intentionally deny-all and have no direct anon/authenticated table grants; no policies were added.
- Documentation commit `6e2a10024c97c80eed35dc420f41a30087b61ee8` completed Build #2272 and Pages Deploy #946 successfully. Live app is updated; changes were documentation-only.
- PR #252 expanded legacy tenant-creation ACL proposal remains Draft with 10/10 workflows passing. No production security, cash ledger, stock, sales, payment, Auth, or subscription configuration was changed.


## Latest continuation checkpoint — 2026-12-29

- Main documentation commit `92376fbfa653a438b5df6b2e5dadcaec59c66ad4` completed Build #2273 (run ID `52502539935`) and Pages Deploy #947 (run ID `52502540007`). Both jobs and all listed steps concluded successfully. The deployed application remains https://assyed159-lab.github.io/al-syed-business-suite/.
- Rechecked Draft PR #252 at exact head `f451fff15797fa8210a57797b240658011e3209c`: current GitHub metadata reports mergeable=true; all 10 distinct workflows for that head completed successfully, including the PostgreSQL ACL integration and app build. It remains Draft and has not been merged or applied to production. The proposal still requires external legacy-client dependency confirmation, staged schema validation, and explicit owner approval before any live ACL change.
- Rechecked Draft PR #243 at exact head `d5b8a961ecc1a8f95ffb42a8dc7f92f59d3d8547`: all 11 distinct workflows passed, including Customer Store Credit PostgreSQL integration and Customer Financial Visibility Deno checks. PR remains Draft and GitHub currently reports mergeable=false; no production permissions or customer-credit RPC changes were applied.
- Rechecked Draft PR #246 at exact head `c308e0fb544949fb793431813fd59fb773abe8bc`: all 10 distinct workflows passed, including staff invitation Deno, voucher permission PostgreSQL integration and full build. PR remains Draft and GitHub currently reports mergeable=false; no production staff-voucher permission migration was applied.
- Refined migration reconciliation using migration slugs rather than literal filename equality: current repository contains 76 SQL migration files and live Supabase history contains 51 records. 46 repository filenames match a live history migration by normalized slug; 30 repository filenames have no corresponding live history slug; 5 live history names have no matching repository filename slug. This is a tracking discrepancy only, not proof that any migration is safe to replay or that its schema effects are absent. Several live history records use generated 14-digit apply versions and shortened names. Do not bulk-replay, reset, or stamp production history; continue read-only catalog/effect reconciliation and construct a faithful disposable baseline first.
- No production database schema, migration history, grants, RLS policies, Auth settings, business/customer/stock/sales/payment/subscription data, or Edge Functions were changed. No paid resources were created.


## Latest current-main security port — 2026-12-29

- The earlier Draft PR #252 was based on a stale mainline and had diverged significantly (142 commits behind main). To avoid carrying a stale integration branch forward, the reviewed legacy tenant-creation ACL containment was re-created on current main as Draft PR #253: https://github.com/assyed159-lab/al-syed-business-suite/pull/253.
- PR #253 head: `f3bd77730353ffc8cc7d67fa5ac76556f5012f78`, based directly on main commit `6ee1aec055af23f80dd04e5194fa3816c4bc3ea7`. GitHub currently reports mergeable=true; it remains Draft and unmerged.
- All 10 distinct PR workflows passed on the exact PR #253 head, including full application build #2275, the dedicated PostgreSQL ACL migration/privilege test, business-settings RLS, branch-scoped financial-read RLS, inventory permission PostgreSQL integration, cloud stock transfer, offline POS reconciliation, support-ticket RLS, cloud backup export and Pakistan voucher-expiry migration. The dedicated push ACL workflow #21 also passed.
- The proposed migration restricts `public.create_business(text)` and `public.create_business_group(text)` to `service_role`, removing EXECUTE from PUBLIC/anon/authenticated. This is test-verified only in disposable PostgreSQL. No production ACL/migration was applied. Confirm external legacy-client dependencies, reconcile/stage against exact live schema, and obtain explicit owner approval before any production rollout.
- No production database, Auth, RLS, stock, sales, cash, payment, subscription, customer or business data was changed. No paid resource was created.


## Read-only offline POS production preflight — 2026-12-29

- Rechecked the exact tested heads directly through GitHub Actions: Store Credit/customer financial visibility PR #255 head `235437a43cfb93b5391873d1a94768c7f6c35cb7` = **11/11 PASS**; POS tax/split tender/returns PR #256 head `e68e0e60c91bda69edfcf6305015adaf78cb01de` = **11/11 PASS**; tax-enabled canonical offline POS integration PR #251 head `56c8cb1752c47d9a4fdadf2b651880fa9ffbdf42` = **4/4 PASS**.
- Fresh read-only production catalog query: migration history contains **51 applied migrations**, latest version `20261224104622`; required baseline tables `branches`, `business_members`, `cash_register_transactions`, `sales`, `sale_items`, and `sale_payments` are present; public RPC `commit_offline_pos_sale` is **not present**. The canonical online `commit_pos_sale(uuid, uuid, jsonb)` exists and is SECURITY DEFINER.
- This confirms offline checkout cannot safely be enabled or wired to production yet: the candidate offline replay RPC is not deployed, and the full ordered migration baseline must be reconciled against the 51 live entries before any migration rollout. Do not use production to test/apply the migration chain. Continue disposable PostgreSQL validation and payload/recovery acceptance tests first.
- No production writes, migrations, RPC deployments, RLS/Auth changes, sales, stock, ledger, customer balances, payments, or subscription changes were made. No paid resource created. Laptop camera scanner remains disabled; mobile POS and Inventory scanning remain preserved.


## Purchases tab white-screen root-cause fix — 2026-12-29

- Reproduced the source-level render failure in `src/Purchases.jsx`: purchase/payment history selectors and CSV export handlers were mistakenly declared inside the shared `Field` input component while the Purchases screen referenced them from its parent scope. This left the parent render with unresolved identifiers and caused the Purchases tab to fail during rendering.
- Moved the purchase/payment history memoized selectors and CSV export handlers into the `Purchases` component scope. Restored `Field` to a small, state-independent input component. Purchase/stock/payment persistence logic and Supabase operations were not changed.
- Added `tests/purchases-tab-scope.test.js` to guard the component scope and prevent the regression.
- Branch: `fix/purchases-tab-white-screen-20261229`. Awaiting exact-head CI and build verification; no merge or live deployment yet.
- No production database, stock, sales, supplier balances, cash ledger, payments, Auth/RLS, or subscription data was changed. No paid services/resources created.

 
## Offline recovery bank-payment parity fix — rebased after Purchases deployment (2026-12-29)

- Recreated the bank-payment recovery-export fix on the latest `main` commit `ea2a2aa68cb874852b8a9504feba329ae2a47258`, which includes the verified Purchases white-screen correction.
- Recovery export now accepts canonical `bank` and normalizes case/whitespace-tolerant `Bank Transfer` to `bank`.
- Added regression coverage for `bank`, `Bank Transfer`, and padded uppercase `BANK TRANSFER`.
- Previous PR #258 could not merge because its base advanced with the Purchases fix; this current-main branch replaces it to avoid merge conflicts.
- Branch: `fix/offline-recovery-bank-payment-after-purchases-20261229`. No checkout/payment processing, stock, ledger, database, Auth/RLS, or production configuration changes. Offline checkout remains disabled pending server-side replay/idempotency and identity-safety verification.
- Awaiting exact-head CI. No production financial or inventory data changed; no paid services/resources created.


## Page-level render recovery guard — rebased after bank recovery export deployment (2026-12-29)

- Recreated the page-level React error boundary on the latest main commit `c0033fd9710238b70322ece4939b86591a7e226a`, after the offline recovery bank-payment fix merged.
- The active workspace page is isolated while navigation, top bar and footer remain outside the boundary. A render crash now shows a concise retry fallback rather than blanking the entire app; changing tabs resets the boundary.
- Error diagnostics remain in the local developer console only; internal stack traces are not shown in the UI.
- Added a regression test for the wrapper and fallback behavior.
- The first draft PR #261 was based on the prior main and has been superseded to avoid a stale PROJECT_STATUS merge conflict.
- Branch: `feat/page-error-boundary-recovery-after-bank-export-20261229`. Awaiting exact-head CI. UI-only; no business data, POS, stock, payment, ledger, database, Auth/RLS, or subscription logic changed. No paid resources used.


## Offline recovery bank-payment parity and page-error recovery deployed — 2026-12-29

- PR #260 merged as `c0033fd9710238b70322ece4939b86591a7e226a`. Added `bank` to supported offline recovery export methods and normalized `Bank Transfer` (case/whitespace tolerant) to canonical `bank`. All 9 exact-head workflows passed. GitHub Pages Deploy run `52516825488` completed successfully.
- PR #262 merged as `1ad9b5b43fd1942dbe17aad4b23422a8b386d221`. Added a page-level React error boundary so a render crash in one module displays a recoverable fallback while keeping app navigation/top bar/footer available. All 9 exact-head workflows passed. Build run `52517134738` and Pages Deploy run `52517134808` completed successfully.
- Superseded PR #258 and PR #261 were closed after recreating their respective changes on the latest main to avoid merge conflicts.
- Offline checkout remains disabled. No production database, stock, sales, payments, supplier balances, cash ledger, Auth/RLS, subscription or customer data was changed. No paid resources/services were used.


## Root application render recovery guard — 2026-12-29

- Added a second, outer error boundary at the React root so failures in the application shell or App-level render can show the same safe retry screen instead of leaving the browser root blank.
- The existing page-level boundary remains in place; the new root guard complements it rather than replacing module-level recovery.
- Added regression coverage for the root wrapper and safe fallback. No runtime global error interception, telemetry upload, or business-data handling was added.
- Branch: `feat/root-render-recovery-boundary-20261229`. Awaiting exact-head CI and build verification. UI resilience only; no POS, stock, cash, payment, ledger, database, Auth/RLS, or subscription logic changed. No paid resources/services used.


## POS tax and customer financial-permission integration audit — 2026-12-29

- Rechecked the current-main integration branches for PR #255 (Customer Financial Visibility / Store Credit permissions) and PR #256 (POS tax, split tender, tax-aware returns/exchanges).
- Disposable CI on their branch tips is green: PR #255 **11/11** workflows passed, including customer Store Credit PostgreSQL permission tests and Deno type-check; PR #256 **11/11** workflows passed, including POS tax/return/exchange PostgreSQL migration and behavior tests.
- Read-only production Supabase inspection confirms the production database is still on migration `20261224104622`; the proposed customer permission and POS tax migrations are not applied. The production POS/return/exchange tables do not yet have the new tax columns.
- Production currently grants customer Store Credit SELECT through generic branch `view` policies. PR #255 replaces that with the separate `customers.view_financials` authorization, so deploying its UI without its migration would be unsafe.
- Therefore neither financial integration PR was merged or deployed. This is an intentional production safety hold, not a failed test. No production writes, migrations, RPC calls, RLS changes, stock, sales, cash, ledger, customer balances, or payment data were changed.
- Both feature branches still show six commits behind current main after the latest UI resilience deployment; reconcile that delta and rerun exact-head checks before any future merge.
- No paid Supabase resources or services used.


## Unified Customer Store Credit + POS Tax integration verification — 2026-12-29

- PR #264: `Integrate customer financial permissions with POS tax and split tender`, branch `integration/customer-credit-pos-tax-latest-main-20261229`.
- Reconciled both feature branches onto current main; three-way merged shared `src/App.jsx` and `src/supabase.js`, preserving the current page-level and root-level render recovery boundaries.
- Resolved colliding migration versions by retaining customer permission migrations `202612260001` and `20261228120000`, and assigning POS tax migrations `20261229130000` and `20261229130001`. Updated the PostgreSQL CI workflow to use the renamed POS migration paths.
- Exact integration head `0c4acb5108456333574b554f5caf5df211439b4f`: **13/13 workflows passed**, including build, Customer Store Credit permission PostgreSQL, POS tax/split tender unit tests, POS tax migration + checkout/return/exchange PostgreSQL behavior, offline POS reconciliation, inventory permission, branch financial RLS, cloud backup, stock transfer, voucher expiry, support tickets, business settings RLS, and Edge Function Deno checks.
- PR #264 is ready for review but intentionally not merged/deployed. Production migrations/RLS/grants and financial/POS behavior remain gated for explicit owner approval after review. Production Supabase database and business data remain unchanged.
- No paid services/resources used.


## Production Supabase read-only security/performance review — 2026-12-29

- Read-only production audit only; no schema, data, RLS, grants, RPC, Auth, or business records were changed.
- Confirmed current production RLS still allows generic branch-view SELECT on `customer_store_credits` and `customer_store_credit_transactions`; PR #264's proposed `customers.view_financials` policies specifically close this visibility gap. Customer table column grants currently include `loyalty_points` and `idempotency_key`; PR #264 explicitly revokes those two column privileges and grants the intended profile fields. The migration remains unapplied.
- Production security advisor baseline: 35 authenticated-callable SECURITY DEFINER functions (includes existing financial/inventory RPC endpoints, including customer credit and POS); 2 RLS-enabled tables without direct policies (`business_transaction_requests`, `supplier_payments`); 1 Auth leaked-password-protection warning; 5 multiple-permissive-policy notices. These are audit findings, not evidence by themselves of an exploitable issue; each RPC and RPC-only table must be reviewed against its internal authorization and intended access model before remediation.
- Performance advisor baseline: 46 unindexed foreign-key notices and 22 unused-index notices. No indexes were dropped or added; unused-index observations are not sufficient reason to remove indexes, especially on a low-traffic project.
- PR #264's disposable PostgreSQL checks remain green (13/13 at its verified head). Production rollout remains gated pending explicit owner approval. No paid services/resources used.


### Follow-up verification: RPC-only legacy tables and customer column access — 2026-12-29

- Confirmed `business_transaction_requests` and legacy `supplier_payments` have no direct table privileges for `anon`, `authenticated`, or `PUBLIC`; their RLS-without-policy advisor findings are consistent with a deny-by-default/RPC-only access design. The authenticated legacy supplier-payment backup RPC separately checks `auth.uid()`, `is_business_admin(p_business_id)`, and bounded pagination.
- Confirmed integrated `getCloudBranchCustomers()` explicitly selects only `id,business_id,branch_id,name,phone,address,membership,notes,created_at`; it does not request restricted `loyalty_points` or `idempotency_key` columns. Customer loyalty points shown in the UI are derived from sale records.
- No production access grants or policies were changed. Continue to keep the production rollout behind explicit owner approval.


## Follow-up production RPC authorization review — 2026-12-29

- Read-only live catalog inspection confirms `public.create_business(text)` and `public.create_business_group(text)` are both `SECURITY DEFINER` functions with an empty search path and internal `auth.uid()` checks, but both currently grant `EXECUTE` to `authenticated`; neither grants `EXECUTE` to `service_role`. These are legacy tenant/group creation entry points without subscription or trial entitlement enforcement, so authenticated users can still invoke unmetered creation paths unless an additional application/business policy blocks them.
- No first-party call to either RPC was found in the current `src/App.jsx` or `src/supabase.js` source. This is not proof that no external/legacy client depends on them. Live `auth.users` catalog inspection returned no non-internal signup triggers, so the older PR #254 migration comment claiming that a verified Auth trigger already provisions first businesses is not supported by the live schema. Do not revoke these RPCs until the intended owner-onboarding replacement path and external-client dependency are verified, then obtain explicit owner approval for the production ACL change.
- The current PR #254 port is stale relative to main (the pre-checkpoint comparison showed 14 commits behind) and remains Draft; it must be reconciled and its comments/tests corrected before review. No ACL or migration was applied.
- Separate live review confirms `issue_customer_store_credit` and `redeem_customer_store_credit` still use broad `has_branch_access(...,'create')` authorization in production. Integrated PR #264 replaces these guards with independent `customers.issue_store_credit` and `customers.redeem_store_credit` checks and adds cross-business/inactive-branch/default-deny PostgreSQL tests. Its latest tested merge commit `b03d7e56d30bd41d58d75b4a10f5a348e1a522c5` passed **13/13** workflows. At the time of this audit it was 2 documentation commits behind main and GitHub reported it non-mergeable; this checkpoint adds another main-only documentation commit, so synchronize the documentation tail and rerun exact-head checks before review. Production Store Credit policies/RPCs remain unchanged.
- Supabase project was inspected read-only and remains healthy. No production migrations, RPC definitions, grants, RLS/Auth settings, business/customer/stock/sales/cash/ledger/payment/subscription data were changed. No paid resources were created.
- This documentation-only main commit completed GitHub Actions Build #2335 and Pages Deploy #964 successfully; the live app deployment was verified. No application source or production configuration changed.


## PR #264 exact-head verification and offline POS continuation — 2026-12-30

- Rechecked PR #264 at exact head `031574c11f09bd1314fd6a964c1f7067caaa96ad`. All **14/14** GitHub Actions checks completed successfully, including application build, customer Store Credit permission PostgreSQL, POS tax/split-tender PostgreSQL, offline reconciliation, stock transfer, backup export, branch financial RLS, business settings RLS, inventory permissions, support-ticket RLS, voucher expiry, supplier-payment backup, and staff invitation Deno checks.
- PR #264 remains open, mergeable, and unmerged. It contains financial permission, POS tax/return/exchange migrations and is still held from production merge/deployment pending explicit owner approval. No production migrations, RLS/grants, RPCs, financial records, or stock were changed.
- Re-inspected offline POS mainline source and readiness documents. The browser IndexedDB outbox and user/business/branch isolation exist; reconnect replay runner and a staged `commit_offline_pos_sale` SQL patch exist, with disposable PostgreSQL tests. However, the staged SQL is explicitly not a versioned production migration and is not applied to the live database. The UI does not enqueue sales or run replay, and offline checkout remains disabled.
- Replay acceptance gaps remain: production migration/baseline reconciliation; granular server-side permission and price-drift contract review; timeout-after-commit and same-key retry behavior; concurrent stock conflicts; and real-browser crash/restart/quota/session-switch acceptance. Do not enable checkout or apply the patch to production until these gates pass and the owner explicitly approves the financial/server rollout.
- Subscription/trial/device licensing remains design-only; the design document confirms there is no active 14-day trial, billing, device activation, or subscription enforcement. Next implementation focus is a no-cost, isolated owner/manual-shop registration and subscription workflow review, without changing production Auth, tenant creation RPCs, billing, or entitlements.
- Laptop webcam scanning remains disabled by product decision; mobile POS and Inventory scanning are preserved. No paid resources used.


## Documentation deployment and subscription implementation audit — 2026-12-30

- The documentation-only checkpoint `35248948c9305a6bfb40847c2dd4f70820140dbb` completed both GitHub Actions workflows successfully: Build **success** and GitHub Pages Deploy **success**, both against the exact commit. No application runtime code or database was changed by this checkpoint.
- Rechecked the repository tree after the deploy. No subscription/device/trial migrations exist in `supabase/migrations/`; the latest numbered migration remains the existing business/permissions baseline, with later dated migrations covering vouchers, staff permissions, and stock transfers only.
- `supabase/tests/subscription_review_postgres.test.sql` is a synthetic test script that says it must run after subscription fixture/migrations 045–048, but those migrations/fixtures are not present in the current repository tree. Therefore this file is not evidence that subscription onboarding, payment review, device licensing, or trial enforcement is implemented or currently passing. Treat it as a future/stale test artifact until its dependencies are restored and reconciled.
- Login currently supports sign-in only; no customer self-registration flow or secure platform-admin shop-creation endpoint is wired into the frontend. The session reads the trusted `app_metadata.platform_admin` claim, but the app does not expose a Super Admin workspace. No service-role credential is present in the frontend and none will be added.
- Safe next step: design and implement the owner/admin workflow only after a verified server-side admin endpoint and tenant bootstrap model are available. Do not add client-side direct Auth user creation, trust browser-supplied platform-admin flags, or expose a service-role key. Production schema/Auth remain unchanged.


## Owner trial subscription metadata access hardening — 2026-12-30

- Ported the owner self-registration/14-day trial database candidate onto the current main baseline as an isolated draft PR. Renamed its migration to `20261230130000_owner_self_registration_trial.sql` so it follows the existing core schema and avoids the offline POS migration version.
- Tightened subscription SELECT RLS: only a business-level `admin`/`owner` or group-level `owner` can read subscription/trial metadata. Ordinary staff are denied. The previous candidate's `is_business_member` policy exposed billing/trial rows to every staff member and was not suitable for production.
- Extended the disposable PostgreSQL test to verify an owner can read the trial but ordinary staff cannot; direct authenticated INSERT/UPDATE/DELETE remain denied.
- This is a candidate migration only. No production Auth trigger, schema, user, business, subscription, or tenant-creation RPC was changed. Exact-current-production-schema clone integration, Auth trigger concurrency/retry tests, signup abuse/repeat-trial policy, payment approval, device token binding/revocation, and expiry enforcement remain required before production rollout.
- Verification checkpoint: latest PR #266 head `040968154e5cd6c18fc9b2148007f46be65b2ad7` completed **11/11 exact-head checks successfully** (owner-registration PostgreSQL integration, application build, and 9 shared regression workflows). The first owner test run exposed a malformed dollar-quote in the staff RLS assertion; the SQL was corrected, and the final exact-head run passed. PR #266 remains Draft; no production rollout.

- Owner provisioning concurrency hardening: the Auth trigger now takes a transaction-scoped advisory lock keyed by the Auth user ID before checking for an existing owner membership. This serializes simultaneous insert/confirmation callbacks for one account so they cannot both pass the duplicate-workspace check. Existing sequential replay test remains in place. Exact-head regression checks are required again; no production trigger was changed.

- Owner registration UI integration candidate: added a login/register mode to the current login screen and a validated `signUpBusinessOwner` Auth signup request. The request supplies only display/business onboarding metadata; the database trigger assigns roles and provisions the tenant after verified email. This UI is in the Draft PR with the un-applied migration, so it is not live. It must ship atomically with the reviewed migration; do not deploy the UI alone.

- Owner registration UI + advisory-lock integration exact-head checkpoint: commit `c534b6e0fbe5083b852724c1e29b041a2d7c3b65` completed **11/11 checks successfully**, including the Vite production build, owner-registration PostgreSQL integration, offline reconciliation, and shared regression workflows. UI remains draft-only and must ship atomically with the owner migration; no production deployment.


## Secure Super Admin owner invitation endpoint candidate — 2026-12-30

- Added a draft Supabase Edge Function at `supabase/functions/admin-invite-business-owner/` for the future Super Admin workspace. It validates the caller's bearer token with Supabase Auth `getUser`, then requires the trusted server-issued `app_metadata.platform_admin === true` claim. Browser-supplied roles, `user_metadata`, and request fields cannot grant admin access.
- The service-role key is read only from the Edge Function environment. The function sends an owner invitation with the locked Al Syed Group metadata; tenant roles and the 14-day trial remain assigned by the database trigger only after email confirmation.
- Added input/claim unit tests. The endpoint intentionally does not accept subscription duration, active/paid status, device count, or payment status. Manual cash activation, audited payment approval, expiry enforcement, device licensing, and invitation rate limiting/audit logging remain incomplete.
- This function is draft-only and is not deployed or wired to the frontend. Required Auth redirect allowlist and platform-admin claim provisioning must be reviewed. Production schema/Auth/secrets remain unchanged.
- Exact-head verification is pending for the new endpoint commit; do not treat it as deployable until Deno tests, type-check, full PR checks, disposable Supabase integration, and security review pass.


- First full regression run after adding the Edge Function exposed a repository-wide test-discovery collision: the Node test runner attempted to execute a Deno-native `.test.ts` file and reported `Deno is not defined`. Renamed the Deno-only test file to `security.deno.ts` and kept it explicitly invoked by the dedicated Deno workflow; rerun exact-head regression checks before considering the candidate verified.


## Owner invitation rate limiting and audit guard candidate — 2026-12-29

- Added additive migration `20261230140000_platform_admin_invitation_guard.sql` with a service-role-only RPC and RLS-protected invitation event table. The RPC serializes concurrent requests and limits each trusted platform admin to 10 invitations/hour and each normalized target email to 3 attempts/24 hours.
- Audit records store only the admin UUID, one-way hash of the normalized target email, and timestamp; browser roles cannot read the table or execute the RPC. The Edge Function now fails closed if the guard errors and returns HTTP 429 when the limit is reached.
- Added disposable PostgreSQL tests for both thresholds and authenticated-role denial; extended the owner-registration CI workflow to apply and test this migration after the trial migration.
- This remains draft-only. The test fixture is synthetic and does not establish compatibility with the exact production schema, Supabase Auth invitation confirmation lifecycle, or operational monitoring. No production migrations, secrets, Auth settings, invitations, or functions were changed.
- Next gates: execute exact-head PostgreSQL and Deno checks; inspect function grants and RLS against production catalog; run full migration-chain integration; verify invite confirmation/idempotency; add operational alerting/retention policy and an owner-controlled process to provision platform-admin claims.


## Super Admin owner invitation UI candidate — 2026-12-29

- Added a Platform Admin page visible only when the restored session carries the trusted server-issued `app_metadata.platform_admin === true` claim. It does not read or accept user_metadata/client role flags.
- The page collects owner name, business name and email only, then calls the protected `admin-invite-business-owner` Edge Function using the current authenticated session. Server-side JWT verification, invitation rate limits and email-confirmation-gated 14-day trial provisioning remain authoritative.
- No browser-side service-role key, direct Auth admin API, client-side tenant creation, manual paid activation, subscription duration editing, or device licensing was added.
- UI is draft-only and the Edge Function is not deployed; this page is not usable on the live app until the migration and function are separately reviewed and owner-approved for production. Exact-head build and regression checks are pending.


- Build regression after adding the Platform Admin screen traced to replacing the PR's existing `src/supabase.js` with the main-branch version, which omitted the already-implemented `signUpBusinessOwner` export used by Login. Restored the branch's existing signup implementation and layered the new invite helper on top; exact-head build/regression checks are being rerun. No production deployment occurred.


## Manual subscription payment approval foundation candidate — 2026-12-29

- Added candidate migration `20261230150000_manual_subscription_payment_approval.sql`: stores approved PKR payments with method/reference, plan, duration, approving admin and paid period; extends a still-active period from its current expiry, otherwise starts from now.
- A single service-role-only SECURITY DEFINER RPC atomically records payment and updates subscription status/plan/period. Direct browser INSERT/UPDATE/DELETE are denied; business owners/admins can read their own payment history only.
- Added disposable PostgreSQL tests for cash approval, JazzCash reference validation, 30-day renewal extension, payment audit and direct-write denial. CI applies this after the owner/trial and invitation-guard migrations.
- This is a backend candidate only. It does not yet provide a UI/business selector or payment evidence review, and it does not implement automatic expiry enforcement, refunds, disputes or reconciliation. The Edge Function must verify the trusted platform-admin claim before calling this RPC. No production schema or subscriptions changed.


## Super Admin manual subscription approval endpoints — 2026-12-29

- Added draft Edge Function `admin-activate-business-subscription`, which verifies the caller with Supabase Auth `getUser` and accepts only trusted `app_metadata.platform_admin === true`. It never trusts browser role flags.
- The endpoint validates business UUID, plan, PKR amount, payment method/reference, duration (1–3650 days) and a request UUID, then calls a service-role-only SQL RPC. Cash can be approved without a digital reference; JazzCash, Easypaisa and bank transfer require a reference.
- Added idempotency to payment approval: the same request UUID and same payload returns the original payment record without extending the paid period twice; conflicting payload reuse is rejected. Renewal extends from the existing paid expiry when still active.
- Added a protected `admin-list-businesses` endpoint that returns only business identifiers/names and limited subscription status/period fields to a verified platform administrator.
- Added Deno input/claim tests and type-check workflows. Manual cash/digital payment approval remains draft and is not deployed; UI integration, evidence review, expiry enforcement, refunds/reconciliation, exact production schema integration and explicit owner approval remain gates.


- Extended the draft Super Admin page with a protected business directory and manual payment approval form (cash/JazzCash/Easypaisa/bank transfer, PKR amount, plan and duration). The page uses only authenticated calls to the two server-side admin Edge Functions; no client-side subscription writes or service-role credentials.
- Added client request helpers for the protected directory and payment approval endpoints. The payment request ID is retained after uncertain failures so retrying cannot double-extend a paid period.
- Legacy businesses with no subscription row can be activated by a trusted admin payment: the SQL RPC creates an expired baseline (not a new free trial) before recording the approved paid period. The disposable PostgreSQL test covers this path.
- All of this remains draft-only; manual activation is not live until exact-head tests, production schema/Auth review and explicit owner approval.


- Hardened the manual payment form retry lifecycle: secure request-ID generation is now inside the guarded submit block, and a fresh key is generated lazily only after the prior approval succeeds. A network/uncertain failure retains the same key to prevent duplicate paid-period extension.


## Owner invitation request-body hardening — 2026-12-29

- The owner-invitation Edge Function now measures the actual UTF-8 request body before JSON parsing instead of relying on the optional `Content-Length` header. This also enforces the 16 KiB limit for chunked requests.
- Draft-only. Re-run Deno, build and all regression checks. No production function or secret changed.


## Platform admin CI path coverage — 2026-12-29

- Expanded the dedicated Deno workflow path filters to include the manual subscription activation and platform business-directory Edge Functions. Changes to these security-sensitive endpoints will now trigger the Deno tests/type-checks even when the owner-invitation function itself is untouched.
- Draft-only. Exact-head workflow and shared regression checks pending.


- Strengthened the manual-payment PostgreSQL test to prove that an authenticated business owner cannot invoke the service-role-only payment approval RPC directly, in addition to being unable to write subscription/payment tables. The intended entry point remains the JWT-verified platform-admin Edge Function.


## Platform-wide subscription receipt anti-reuse guard — 2026-12-29

- Preserved the earlier payment-reference fraud-prevention requirement in the new manual-approval model: one normalized JazzCash, Easypaisa or bank-transfer reference can be used for only one shop across the entire platform.
- Added a global unique index on `(payment_method, lower(trim(payment_reference)))`, excluding cash receipts. Case and leading/trailing whitespace variants collide; identical text under a different payment method remains allowed.
- Expanded disposable PostgreSQL integration tests to reject cross-shop duplicates independently for JazzCash, Easypaisa and bank transfer, and to verify cross-method namespace separation. Exact-head CI pending.
- Draft only; no production payment or schema change.


## Database-level subscription expiry enforcement candidate — 2026-12-29

- Added migration `20261230160000_enforce_active_business_entitlements.sql`. It blocks operational INSERT/UPDATE/DELETE after trial or paid expiry using database triggers, not only a browser warning.
- The trigger is explicitly SECURITY DEFINER with an empty search path. This is required because ordinary staff cannot SELECT subscription metadata under RLS; the write guard must still see the real row and reject expired writes instead of accidentally treating hidden rows as legacy.
- Existing businesses with no subscription row at migration time are backfilled as explicitly grandfathered. New businesses missing a subscription row are denied operational writes, closing the legacy-RPC bypass. Grandfathering is automatically cleared when a paid period is recorded or a subscription leaves active status.
- Security/membership recovery, branch administration, billing, device management and support tables are deliberately excluded from operational expiry triggers so owners can recover access, revoke staff and renew after expiry. Operational sales, inventory, purchases, customers, cash, expenses, supplier payments, returns and vouchers are guarded where the table has a `business_id` column.
- Added a disposable PostgreSQL test that proves staff cannot read subscription rows but expired trial/paid writes are still blocked, active trial/paid writes work, existing legacy shops remain available, and newly created businesses without a subscription row are blocked.
- Draft-only. Exact production schema/table inventory, RPC/trigger interactions, device-session binding and full regression checks remain required. No production schema or data changed.


- The entitlement fixture seeds one pre-subscription legacy shop before migrations run. Updated owner-signup assertions to distinguish that baseline shop from the newly confirmed owner workspace; this keeps the original unconfirmed-signup/idempotency assertions valid while exercising legacy backfill later in the same disposable migration chain.


## Per-business device activation foundation candidate — 2026-12-29

- Added a database-controlled device activation table and RPCs. Each business has a separate active-device allowance; only a business owner/admin can activate a new installation or deactivate an old one, while staff can reuse an already-active installation.
- Device activation checks the actual entitlement expiry: valid 14-day trial, valid paid period, or an explicitly grandfathered pre-subscription shop. Expired trial/paid accounts and businesses missing a subscription row cannot activate a device. Device deactivation remains available after expiry for recovery.
- Subscription row locking serializes concurrent activations so two devices cannot race past the configured device count. Browser roles cannot directly write activation records.
- This uses a random per-installation browser/PWA identifier, not hardware fingerprinting. Cryptographic device-session token binding, rotation/revocation, and automatic app login/restore wiring are still required before device licensing is considered complete.
- Added disposable PostgreSQL coverage for device limits, owner/admin-only activation/deactivation, staff reuse of an active device, expired trial/paid denial, legacy-grandfathered access and post-expiry device deactivation. Exact-head checks pending.
- Draft only. No production schema, sessions, device records or secrets changed.



## Production release preflight — read-only verification (2026-12-30)

- Supabase project `aislofgcolnmkredddab` is `ACTIVE_HEALTHY` (Postgres 17). Read-only migration-history inspection shows the latest applied version is `20261224104622`; the candidate owner/subscription/device, POS tax and offline replay migrations are not applied.
- Live schema checks confirm `public.business_subscriptions` is missing, device licensing tables are missing, and the expected POS tax columns are absent from `sales`, `sale_items`, and `sale_payments`. Therefore owner trial/licensing, POS tax/split tender, and offline replay must not be presented as live features or enabled against production yet.
- Live function ACL inspection confirms authenticated users can execute SECURITY DEFINER `create_business(text)` and `create_business_group(text)`; this matches the known legacy tenant-creation security blocker. The live Store Credit issue/redeem RPCs are also SECURITY DEFINER and callable by authenticated users; their exact customer-module permission enforcement remains a release gate. Do not bulk-revoke SECURITY DEFINER functions: the existing POS RPCs also require authenticated execution and must be individually reviewed.
- Supabase security checks currently report leaked-password protection disabled and 35 authenticated-callable SECURITY DEFINER functions. These are findings for scoped review, not permission to change production Auth settings or bulk-revoke RPC grants.
- Exact candidate workflow checkpoints independently re-queried on 2026-12-30: owner/Super Admin `ef09a3e3517758c573fd698918b10d26f936358e` — 11/11 success; offline POS atomic replay `c75c13d2507cc60c74442afa73730d6fe4460ae5` — 11/11 success; POS tax/Store Credit integration `679ebfe08b9515a05dd8d1c917e8dd546a9bd398` — 13/13 success. These are disposable-test/code checks only, not production rollout approval.
- No production SQL writes, migrations, RLS/grant changes, Auth settings, Edge Function deployments, secrets, sales, stock, payments, subscriptions, devices, or paid resources were changed during this preflight. Keep all sensitive rollout work gated on exact ordered-schema staging, real Supabase Auth/Edge lifecycle acceptance, and explicit owner approval.



## Latest exact-head integration and owner/device review — 2026-12-30

- Rechecked the live open PR heads against current main `c9c1b7a1028240cc842bcac62e6e894ce4e19c16`.
- PR #264 POS tax + customer Store Credit integration: head `679ebfe08b9515a05dd8d1c917e8dd546a9bd398`; all **13/13** exact-head pull-request workflows completed successfully (including build, customer financial visibility Deno, Store Credit permissions PostgreSQL, POS tax/split tender unit + migration checks, inventory permissions, offline reconciliation, stock transfer, cloud backup and RLS checks). It is open and no longer Draft, but is **3 commits behind current main**. It contains customer financial permissions and POS/returns/tax financial migrations; do not merge/apply to production until reconciled, exact-head checks rerun, ordered live-schema compatibility reviewed, and owner explicitly approves the financial rollout.
- PR #265 offline POS integration: head `11570cc3f7dc4ce255d9663fbc9502580f523a50`; all **11/11** exact-head workflows passed. It remains Draft and is **3 commits behind current main**. It depends on PR #264 tax foundation and still requires the documented complete ordered-schema, crash/restart, uncertain-commit, stock-conflict, and real-browser recovery acceptance gates. Offline checkout remains disabled in production.
- PR #266 owner registration / Super Admin / manual subscription / device licensing: head `d27d0e453627e5fa3f30f344cf0a4ab602ffd2d4`; all **12/12** exact-head workflows passed. It remains Draft and is **3 commits behind current main**. Its code includes verified-email owner provisioning, trusted platform-admin invitation and manual payment approval Edge Functions, subscription entitlement enforcement, device activation and per-user device session-token enforcement. The first trusted platform-admin App Metadata claim and required Edge Function secrets are manual release dependencies; no live Auth user, secret, Edge Function, migration, subscription or device has been changed.
- Scoped code review note for PR #266: device session tokens are keyed by (business_id, device_id) and additionally bound to one user_id. The browser enrolls on authentication and stores the token per business. Add/confirm an explicit shared-browser staff account-switch regression and verify token refresh/revocation behavior before considering this a production licensing boundary. Do not treat the synthetic PostgreSQL checks as a real Supabase Auth/Edge lifecycle test.
- All three candidate branches compare as diverged and **3 commits behind** current main. Reconcile onto current main and rerun checks at the resulting exact heads before review/merge. Do not merge stale heads based solely on earlier green workflows.
- Production remains unchanged: no migrations, Auth settings/claims, Edge Functions, secrets, financial records, sales, stock, payment, subscription, device licensing, or paid resources were changed during this review.


## Shared-browser device account-switch regression — 2026-12-30

- Added a focused PostgreSQL regression scenario to PR #266 branch `feature/owner-trial-rbac-hardening-20261230`.
- New test commit: `c3d18b9a77d0b3dac445288b8aaa1b18ac30aa58`.
- Test sequence covers: staff reuses an already activated shared browser; staff receives a user-bound token and can write; the previous owner's token is rejected after account switch; owner re-enrolls the same licensed browser and regains write access.
- PR #266 now points to this exact head and remains Draft. The commit currently has **no GitHub Actions runs/checks visible yet** (status API reports pending with zero statuses); do not mark the added test passed until its PostgreSQL workflow actually executes.
- This test-only change does not touch production database, app deployment, secrets, Auth settings, financial records, or live device licensing.


## Follow-up verification — device account-switch test and workflow wiring — 2026-12-30

- Rechecked PR #266 after the new test commit. Exact head remains `c3d18b9a77d0b3dac445288b8aaa1b18ac30aa58`; it is still Draft.
- Confirmed `.github/workflows/owner-registration-trial-postgres-check.yml` explicitly applies the device licensing and device session-token migrations, then executes `supabase/tests/business_device_session_tokens.test.sql`. The added shared-browser regression is therefore included in the existing disposable PostgreSQL workflow; no extra workflow file is required.
- GitHub Actions currently shows the previous run at `d27d0e453627e5fa3f30f344cf0a4ab602ffd2d4` (12/12 success), but no run/check result is yet visible for the new head `c3d18b9a77d0b3dac445288b8aaa1b18ac30aa58`. Do not claim the new test passed until a run tied to that exact SHA completes.
- Current main is now `693bc55e4e5c6d8213f82c7243e7f0dd04a63fbd`. PR #266 base is still `62a174ef82660b1ffd4d8efaab888d5ffc56d719`; comparing its head with current main shows a diverged branch, 64 commits ahead and **5 commits behind**. Earlier 3-behind notes are superseded. Reconcile before any merge/release.
- Reviewed client token plumbing: the browser stores one token per business and the REST wrapper attaches the token associated with the current session's business. Enrollment derives the token from the authenticated user ID, so a second user signing into the same browser replaces the business token with that user's proof; signing back in re-enrolls and restores the original user's proof.
- The new SQL test covers staff reuse, staff write success, rejection of the previous user's token after switch, and owner re-enrollment. It is still a synthetic PostgreSQL test; real Supabase Auth/Edge/browser account-switch acceptance remains a separate release gate.
- No production migrations, Auth settings, secrets, Edge Functions, live licensing, financial data, or paid resources were changed.



## PR #266 branch reconciliation — 2026-12-30

- Safely reconciled PR #266 branch `feature/owner-trial-rbac-hardening-20261230` with current `main` using merge commit `919c9ccdd4ebe37d7a91865a3735ea508d86f048`.
- The only file changed on main since PR #266's base was `PROJECT_STATUS.md`. Its main-only appended release-preflight/device review entries were preserved alongside the PR branch's owner/subscription/device implementation notes; no application or migration files were overwritten.
- PR #266 now has a clean ancestry relationship with current main: **65 commits ahead, 0 behind**; GitHub reports mergeable=true. It remains Draft and unmerged.
- Exact merge-head checks have started and are queued (13 checks visible, including build, owner registration/trial PostgreSQL, owner-admin Edge Function, subscription UI, inventory/financial RLS, offline POS, stock transfer and backup). No PASS claim until each exact-head check completes.
- No production deployment, production database change, secrets/Auth change, financial operation, or paid service was performed. This is branch reconciliation only; production rollout remains owner-approval gated.



## Working feature implementation — platform shop suspend/reactivate — 2026-12-30

- Implemented a new Super Admin shop lifecycle control in PR #266 branch `feature/owner-trial-rbac-hardening-20261230`: suspend an operational shop and reactivate a suspended shop.
- Added UI controls in `src/PlatformAdmin.jsx`, a guarded frontend call in `src/supabase.js`, and a server-side Edge Function candidate at `supabase/functions/admin-set-business-status/index.ts`. The endpoint validates the real Supabase session and trusted `app_metadata.platform_admin` claim before invoking a service-role-only database RPC.
- Added candidate migration `20261230190000_platform_shop_status_controls.sql`. It creates an admin audit log and a service-role-only status RPC. Reactivation restores only a still-valid trial/paid period (or an explicitly grandfathered entitlement); it does not extend dates or grant a fresh trial. Expired subscriptions remain expired.
- Added disposable PostgreSQL test `supabase/tests/platform_shop_status_controls.test.sql` covering suspension, audit record, trial reactivation without date extension, expired-shop reactivation denial, missing admin identity and authenticated-owner denial. Added it to the owner/trial workflow.
- Added the new Edge Function path and type-check step to `.github/workflows/owner-admin-function-check.yml`.
- Exact current PR head at time of this entry: `9271dc5eaea3936d4ff3eacde2e9858a0b324e05`; a previous workflow run on earlier head `5dfc1c22c956a7554bc49a974b60b1df87a5e274` exposed a missing `auth.role()` helper in the disposable fixture. The fixture and test now define/set the role claim, but the corrected exact-head PostgreSQL run is still in progress and must be inspected before calling this feature verified.
- The new Edge Function is not deployed, the migration is not applied to production, and no live shop, user, subscription, or payment was changed. Production rollout remains approval-gated.


### Platform shop lifecycle implementation — verification update

- Latest PR #266 code head after implementation: `8d1dea905a9d12f8343232c48443db3072b24e14`.
- Exact-head Owner Admin Edge Function workflow: **success**. This includes Deno type-check of `admin-set-business-status/index.ts`.
- Exact-head Owner Subscription Status UI workflow: **success**. Existing UI regression and application build within that workflow completed successfully.
- Exact-head main application build and owner/trial PostgreSQL workflow were still in progress at this checkpoint; do not call the full feature green until the latter completes.
- Earlier PostgreSQL failure at `5dfc1c22c956a7554bc49a974b60b1df87a5e274` was diagnosed from the job log: the disposable fixture lacked `auth.role()`. Added the helper and explicit service_role/authenticated JWT role claims to the fixture/test; corrected rerun is tied to the later PR head.
- Production remains unchanged. Candidate migration and Edge Function must not be applied/deployed until complete verification and explicit owner approval.


- Follow-up correction: the first attempt to add the fixture's JWT-role helper accidentally altered SQL dollar-quoting and the next disposable fixture run failed before migrations. Restored both `auth.uid()` and `auth.role()` function dollar quotes, then expanded the shop-status test to cover a still-paid shop as well as a live trial and expired subscription.
- Latest code/test head is now `1d5e96c730d28d01eff499812f352fb34d1aa50b`. A fresh full workflow set has been queued for this exact head; results are pending. Earlier build, UI, and Deno checks were green on the immediately preceding head, not a substitute for this exact-head run.


- The corrected PostgreSQL run passed the fixture and migration setup but exposed a test-fixture omission: the paid-shop row was marked active without a future `current_period_ends_at`. Added an explicit 15-day paid period to the test data; this is a fixture correction, not a change to entitlement logic. Latest rerun must verify paid reactivation and unchanged expiry on the exact new head.


## Platform shop lifecycle feature — exact-head verification complete

- Latest PR #266 code head: `104f6008dc8d72dda48e9a361356277f18248541`.
- The disposable Owner Registration/Trial PostgreSQL workflow passed end-to-end on this exact head, including all preceding owner registration, invitation guard, payment approval, entitlement enforcement, device activation, device session-token tests, and the new platform shop status migration + lifecycle test.
- New suspend/reactivate coverage now verifies: live trial suspension and reactivation without extending trial dates; paid subscription suspension and reactivation without extending paid expiry; expired shop remains expired after reactivation; audit event creation; authenticated shop owner cannot call the service-role-only RPC or directly alter subscription state.
- Exact-head GitHub checks: all 13 completed successfully (build, owner/trial PostgreSQL, owner-admin Edge Function type-check, subscription UI, offline POS reconciliation, stock transfers, backup, supplier payments, inventory permissions, business settings, support tickets, voucher expiry, and branch financial RLS).
- This confirms the candidate code and disposable test integration only. PR #266 remains Draft; the new migration and Edge Function are not deployed, and production Supabase schema/Auth/secrets/users/payments remain unchanged pending explicit owner approval.

- Final documentation-only reconciliation commit: `da1f0d60d849238aa610c88933ccd2c720472d8f` (PR #266 branch now includes all main-only status updates; GitHub reports the PR mergeable and clean).
- All 13 exact-head checks on `da1f0d60d849238aa610c88933ccd2c720472d8f` have completed successfully, including the full PostgreSQL lifecycle chain and Edge Function/UI/build checks. The previous code-only head `104f6008dc8d72dda48e9a361356277f18248541` also passed the same full set before the docs-only merge.
- PR #266 intentionally remains Draft pending isolated release review and owner approval. Production migration, Edge Function deployment, Auth metadata/secrets and live subscription changes have not been applied.


## POS tax, split tender and Store Credit integration branch reconciliation — 2026-12-30

- PR #264 branch `integration/customer-credit-pos-tax-latest-main-20261229` was reconciled with current main using merge commit `092769f133a747a42a0efdf8cb7cc9081cc5f21e`. The main-only changes since its previous base were confined to `PROJECT_STATUS.md`; application code and financial migrations on the PR branch were preserved.
- PR #264 now targets current main `39e614e4a70c5c3010d8df523564e3a114b89a85`; GitHub reports mergeable=true and clean.
- All 14 exact-head checks passed: POS tax/split tender PostgreSQL integration, Store Credit permissions PostgreSQL, POS UI/build regression, staff invitation Deno, offline POS regression, build, inventory permissions, financial RLS, business settings, support tickets, backup, supplier payments, vouchers, and stock transfers.
- The branch contains working POS tax (inclusive/exclusive), split tender/cash-change accounting, tax-aware invoices/returns/exchanges, customer financial visibility and Store Credit permission/UI integration. It remains unmerged because applying its financial/stock migrations and exposing the new checkout RPCs to production requires isolated release review and explicit owner approval.
- Production database, sales, stock, cash ledgers, customer credit balances, and payment data remain unchanged. PR #264 is code-ready in its isolated branch, not yet shop-live.


## Offline POS replay safety work — 2026-12-30

- PR #265 branch `integration/offline-pos-atomic-replay-main-20261230` now has an explicit default-off gate: `VITE_OFFLINE_POS_CHECKOUT_ENABLED`. Without the exact `true` value, offline POS can use its verified cached catalogue but cannot enqueue offline sales, show offline split-tender controls, or replay pending records.
- Added a unit test for the flag's default-off behavior and release documentation. The flag is intended to be enabled only after the matching replay migration is deployed and real-shop acceptance is approved.
- Latest PR #265 head: `4d7fbc38aa6cd1e44443499fd9e8dbf2cd5c1efe`. This latest flag change has not yet received exact-head CI confirmation.
- PR #265 remains Draft and has a branch-integration conflict with current main/PR #264 because it carries an earlier copy of the POS tax/returns foundation and overlapping `Sales.jsx`, `supabase.js`, and `PROJECT_STATUS.md` changes. It must be reconciled against the now-tested PR #264 code before any merge; do not enable offline checkout in production.
- Production offline checkout remains disabled. No live offline sales, stock, cash ledger, or database changes.


## Production POS tax/return migration compatibility preflight — read-only — 2026-12-30

- Queried the live Supabase pg_get_functiondef for commit_pos_sale, commit_sales_return, and commit_sales_exchange. Every required old-code anchor used by PR #264's guarded text-replacement migrations was present (18/18 anchor checks true). This reduces the risk of migration abort due to production function drift.
- Queried information_schema.columns: all candidate POS tax columns on business_settings, sales, sale_items, sales_returns, sales_return_items, sales_exchanges, and sales_exchange_items are currently absent. This confirms the production project has not yet received these migrations.
- No migration was applied and no sales, returns, exchanges, inventory, cash ledger, customer credits, or payment rows were modified. The read-only compatibility check is not production rollout approval.


- Supabase security review follow-up: replaced the new shop-status RPC's deprecated auth.role() check with the current auth.jwt()->>'role' claim and extended the disposable fixture accordingly. This keeps the server-only service_role guard aligned with current Supabase guidance. Exact-head rerun is pending; no production change.


- The first auth.jwt() fixture rerun exposed a second dollar-quoting defect in the test helper (the migration itself type-checks). Corrected both helper definitions using literal-safe replacement and removed the now-unused deprecated auth.role() fixture helper. Latest exact-head PostgreSQL verification is pending; no production change.


- Final exact-head verification after replacing the deprecated auth.role() guard with auth.jwt()->>'role' and repairing the disposable fixture: PR #266 head 3d2d4c7f7a8ed010cf62ef6da22274f20fcc005a completed **13/13 checks successfully**, including the full owner/trial/device/shop-status PostgreSQL migration chain, Edge Function Deno check, UI regression and build. PR remains Draft; production is unchanged pending owner approval.


- Additional read-only production ACL check: live commit_pos_sale, commit_sales_return and commit_sales_exchange are SECURITY DEFINER, executable by authenticated, not executable by anon. Their function bodies require auth.uid() and branch-module permission checks. No grants were changed; generic security-advisor warnings are being reviewed individually, not bulk-revoked.


- PR #264 final documentation-reconciled head `2bd4cbc284dade4379954606cb660f93e072082e` completed **14/14 exact-head checks successfully** after the main-only status updates were merged. This includes POS tax/split tender and Store Credit PostgreSQL tests, UI/build, return/exchange accounting, inventory/financial RLS and shared regression suites. PR is not merged or deployed; financial migration rollout still requires owner approval.

## Existing-account manual shop registration — 2026-12-30

- Added a trusted platform-admin path for registering a new shop under an already email-confirmed owner account. New owners continue through the email invitation flow; existing owners can use their existing login.
- The new server-only provisioning RPC creates a separate Al Syed Group, business, owner/admin memberships, Main Branch and PKR settings, plus an audit event. It is idempotent by request ID and rejects reuse with changed details.
- This manual registration path deliberately creates an **expired** subscription baseline and grants no second free trial. The platform admin must record a verified cash/JazzCash/Easypaisa/bank payment to activate the shop.
- Added the Super Admin UI form, client helper, restricted Edge Function, disposable PostgreSQL test and Deno authorization/input tests. The UI clarifies which form to use for new versus existing owner accounts.
- Exact code head before this documentation update: `4a8a645686a8640896b801519c08da36e8ad1c10`; all **13/13 exact-head checks passed**, including the complete owner/trial/device/shop-status/existing-owner PostgreSQL chain, Edge Function Deno checks, app regression suite and production build.
- PR #266 remains Draft and unmerged. The migration and Edge Function are not deployed; production Auth, users, subscriptions, payments, device licenses and database schema remain unchanged. Production rollout still requires owner approval and the one-time trusted platform-admin App Metadata bootstrap described in `supabase/docs/PLATFORM_ADMIN_BOOTSTRAP.md`.


## Main synchronization checkpoint — 2026-12-30

- Synchronized this candidate branch with the documentation-only main checkpoint `28dd0a2d2f7ebc5c39267c5dd872b6404b7954a7` using a two-parent merge commit. Application, migration and Edge Function content from the candidate branch was preserved; only `PROJECT_STATUS.md` received the latest shared checkpoint.
- Previous candidate exact-head checks remain historical evidence only. GitHub Actions must complete again on the new merge head before this branch can be described as fully green.
- This synchronization did not merge the feature PR into main and did not change production Supabase, live data, Auth, secrets, payments, subscriptions, inventory or sales.


## Super Admin directory and device refresh isolation — 2026-12-31

- Continued the existing Owner/Super Admin subscription and device-licensing work in PR #266; no production changes.
- The shop directory had separate initial and manual refresh implementations without a shared latest-request guard. Consolidated them through one sequence-guarded loader so a late older response cannot replace a newer directory.
- Device licensing previously retained the prior selected shop's device rows while the next shop was loading, and overlapping refreshes could overwrite current rows. The panel now clears rows on shop change, keys its component to the selected business, and ignores stale device-list responses. Cleanup invalidates in-flight requests.
- Added `tests/platformAdminRefreshRace.test.js` coverage. Owner invite, provisioning, payment approval, shop suspension/reactivation and device revoke actions were not changed.
- Code commit: `4a0a6281dc3f21c153da9d7298ae5111d2cb9023`; tests: `d9dec5fcc364d6e6e5f41dab4425ea8511914c24`, `1ddd77368ce4520e2218779ab4752444ca39294f`, `3b5e7ae264f9eedab10dc02d1016dccc0660b5d2`.
- PR #266 remains Draft/unmerged. Live platform-admin claim, invitation redirect, service secrets, migrations and Edge Functions remain untouched; explicit owner approval is required before production activation.


## Super Admin payment retry payload integrity — 2026-12-31

- Reviewed the manual subscription payment approval UI. If the server committed a payment but the response was lost, the UI retained the idempotency key but allowed the operator to change shop/plan/amount/method/reference/duration before retry. That could reuse one key with a different payload and prevent safe recovery.
- The first submission now freezes the exact payment payload in component state and retries with that same payload and request ID. Payment inputs, selected shop and confirmation checkbox are disabled while an uncertain request is pending; the retry action is labelled explicitly. Successful approval clears the pending snapshot.
- Added regression coverage in `tests/platformAdminRefreshRace.test.js`. This protects same-session retries; persistent recovery across a full page reload remains a separate hardening item.
- Code commit: `17ade38621cb1028adfcec23028f38fae57df172` plus input-lock correction `23062e561bffaab980294bef5dff4d0ee5963e31`; test commit: `082d9b711d690abee7559f8845f9e2e58192bbd8`.
- PR #266 remains Draft/unmerged; no live payment approval or subscription change performed.


- Follow-up regression test file was corrected and expanded to cover the exact frozen payment payload retry; latest test-file commits: `0af483a4062317e47c2f93fac359e07eeb1d0def` and `75b18210ca37af7a88e18627a44487ec0bcc11a9`. Current PR head is `75b18210ca37af7a88e18627a44487ec0bcc11a9`; 12 workflow runs are queued and no result is claimed yet.


## Super Admin / owner subscription branch — exact-head verification — 2026-12-31

- Exact tested PR #266 head: `df1a8e8f4148413be4a12ae87be6636f19538925`.
- GitHub Actions: **13/13 checks PASS; 0 failures; 0 pending**. This includes build, owner registration/trial PostgreSQL, owner invitation guard, subscription status UI, Owner Admin Edge Function, device-related dependent checks, inventory permissions, branch financial RLS, support-ticket RLS, voucher expiry, stock transfers and cloud backup.
- The verified head includes the shop-directory/device refresh isolation and frozen idempotent manual-payment retry payload changes. No payment was recorded and no shop was provisioned by this verification.
- PR #266 remains Draft/unmerged. Production migration, trusted platform-admin claim, Edge Functions, `DEVICE_TOKEN_SECRET`, owner invitation redirect and live subscription/payment activation remain untouched pending isolated full-baseline release review and explicit owner approval.


## Manual subscription payment retry survives page reload — 2026-12-31

- Follow-up review found the manual-payment idempotency snapshot existed only in React memory. If the server committed a payment but the response was lost and the Super Admin page reloaded, the request ID/payload were lost and a new approval could create a second extension.
- The exact pending request ID and frozen payload are now saved in tab-scoped `sessionStorage` before the RPC is sent. Reload restores the shop, plan, amount, payment method/reference, duration, confirmation and original idempotency key; the form remains locked and retries the exact request. Successful approval clears the snapshot.
- Recovery is bound to the same authenticated platform-admin user ID. A different admin account discards the pending snapshot rather than retrying another administrator's payment. Only a narrow `getCurrentUserId()` helper is exported; access tokens are not exposed to the component. If session storage is unavailable, the payment request is not sent, avoiding an unsafe unpersisted retry.
- Added regression coverage in `tests/platformAdminRefreshRace.test.js` for reload recovery, admin binding and token non-exposure.
- Implementation commits: `d24bd1aa531954a20aa5c7fa6d29654f9e0ef1a7`, `18b8a6530c02e1e67722e7106a377f26dee9d3f0`, `0c02156c95456e72797decbb0f98f69b8427411e`, `b1f8d494283a66f7072943c9d638326c3998d2c4`; test commits: `c35d1f336467863f4f923a606a7cb18615b4825b`, `576b016181c28c7122f00cd2702b7fca8e27a5e2`, `1aaa34b0c8cf9f4fcadc2cea3e44880a7c9e94ee`.
- PR #266 remains Draft/unmerged. No live payment was recorded and no production subscription, Auth, secrets or database state was changed.


- Follow-up hardening: restored session snapshots are validated against the server's payment constraints before reuse (two-decimal PKR amount, supported method, reference length/minimum for non-cash methods, valid duration, UUIDs and matching admin). Invalid/stale snapshots are discarded rather than sent. Commits: `e7048cbbabab3c3aa2a68b00ebe913d3137b996a`, `eabf825e73851d3d98bdd6821736fa7dd07633db`.


## Payment reload regression assertion correction — 2026-12-31

- Latest PR #266 CI exposed one stale source-text assertion in `tests/platformAdminRefreshRace.test.js`: the test expected a later `setPaymentRequestId(...)` call, while the implementation correctly initializes the state directly from the restored snapshot using `useState(restoredPayment?.requestId || "")`.
- Updated only the regression assertion to match the actual state initializer. No application behavior or payment logic changed.
- Fix commit: `9cfece36e369b244b7ce738b9264f68f015de014`. Exact-head CI must rerun before declaring the branch green.
- The previous head `e49b7739204809b7508a44f5ed5497d10730f18f` had 4 workflows fail for this same single assertion (392/393 Node tests passed); its PostgreSQL-specific jobs and other independent workflows passed. The fix is intended to clear the common Node-suite failure, but is not yet verified.
- PR #266 remains Draft/unmerged. No production Auth, migrations, Edge Functions, secrets, subscriptions, payments, business data or paid resources were changed.


## Owner subscription retry fix — exact-head CI passed — 2026-12-31

- Exact application/test commit `9cfece36e369b244b7ce738b9264f68f015de014`: **12/12 GitHub Actions workflows PASS; 0 failures**. The corrected page-reload recovery assertion now passes in the full regression suite, and the build, owner registration/trial PostgreSQL, Owner Admin Edge Function, subscription UI, backup, stock transfer, inventory permissions, branch/business/support RLS, voucher expiry and offline reconciliation workflows all passed.
- The only application/test change since the previous failing head was the test assertion: it now checks the actual lazy state initializer `useState(restoredPayment?.requestId || "")`. No payment implementation changed in this fix.
- Documentation checkpoint commit: `5f07660bed18c98251752028a8e30a08c071ecf0`; no application code changed after the tested commit.
- Read-only production schema reconciliation reconfirmed 51 migrations applied through `20261224104622`. The core business/group/membership/branch/settings tables required by the owner-provisioning functions exist with the expected key columns. The new subscription, payment, invitation-audit, provisioning-audit and device-licensing tables do not yet exist; POS tax columns are also absent. This is expected candidate-schema drift, not permission to apply the migrations.
- The ordered candidate migration chain is additive and creates the subscription baseline before payment approval, entitlement enforcement, device licensing, shop-status controls and existing-owner provisioning. It still needs a disposable full-baseline migration run and final Auth/Edge integration; no production migration was applied.
- PR #266 remains Draft/unmerged. No production Auth, secrets, Edge Functions, payments, subscriptions, shop statuses, operational data or paid resources were changed.


## Additional production membership-read security finding — 2026-12-31

- Read-only production privilege audit found `authenticated` currently has SELECT privilege on `business_members` and `business_group_members`, while row-level security is disabled on both tables. The app's normal lookup filters by the signed-in `user_id`, but that client-supplied filter is not an authorization boundary; a signed-in user could query other membership rows through the Data API.
- This is a pre-existing live-schema exposure, not caused by the owner-payment retry change. No production grants, RLS policies or data were modified.
- Added to the security release checklist: review all app dependencies and design a tested self-membership/admin-scoped read policy or narrow SECURITY DEFINER lookup before production hardening. Do not blindly enable RLS because branch/staff management and owner subscription policy lookups depend on membership reads.

- Follow-up confirms the same privilege pattern also applies to `businesses`: authenticated SELECT is granted and RLS is disabled. The existing client filters business rows by the IDs from its own membership lookup, but those query filters can be changed by a signed-in caller. This means the exposure includes cross-tenant business names/group IDs as well as membership rows.
- The normal Staff & Access Management screen reads `branch_memberships`, not the two global membership tables; the core app membership resolver reads only rows filtered to the current user's ID. This supports a future self-row-only RLS policy design for `business_members` and `business_group_members`, but `businesses` needs an owner/member-scoped read path. A tested security change must preserve multi-business and group-owner selection. No live access policy was changed.


## Supabase security advisor snapshot — 2026-12-31 (read-only)

- Production security advisor reports 35 SECURITY DEFINER functions callable by `authenticated`. Many are intentional permission-checked RPC boundaries (POS, purchases, returns, stock, cash and branch permission helpers), but each must be reviewed for caller authorization and fixed `search_path`; do not blanket-revoke them because the application depends on these RPCs.
- Advisor also reports RLS enabled with no policies on `business_transaction_requests` and `supplier_payments`. This appears consistent with RPC-only write/read boundaries but must be checked against actual app access paths.
- Supabase Auth leaked-password protection is disabled. Enabling it is an Auth configuration change and remains a separate owner-approved release action.
- Together with the directly confirmed SELECT-without-RLS exposure on `businesses`, `business_members` and `business_group_members`, this creates a required security-hardening review before commercial rollout. The advisor was read-only; no production grants, policies, functions, Auth settings or data were changed.


## Correction: production membership RLS false-positive reclassified — 2026-12-31

- A follow-up catalog audit corrected the earlier interpretation of `row_security_active()`: it returned false because the read-only SQL connection runs as the table owner (`postgres`), which bypasses ordinary RLS. It did **not** mean RLS was disabled.
- Direct catalog inspection confirms production RLS is ENABLED on `businesses`, `business_members`, `business_group_members` and `branch_memberships`. The first three have scoped SELECT policies: users can see their own business membership/group membership, business admins can see their own business memberships, and group owners can see businesses/memberships linked to their group. No broad authenticated read policy was found. Therefore the previously recorded cross-tenant membership/business read exposure was a false positive and is withdrawn.
- `business_transaction_requests` and `supplier_payments` also have RLS enabled with no policies, and authenticated users have no SELECT privilege on either table. This is consistent with the intended RPC-only access path; no direct read access was detected.
- A fresh catalog inventory found 37 public SECURITY DEFINER functions; all 37 explicitly set an empty `search_path` (zero missing). 36 reference `auth.uid()`; the remaining function references `auth.role()` for service-role-only provisioning. The advisor's callable-function warning therefore needs function-by-function authorization review, not blanket revocation. The Auth leaked-password protection warning remains a genuine configuration hardening item.
- No production data, RLS policies, grants, functions or Auth settings were changed during this audit. The earlier notes that described membership tables as RLS-disabled and exposed are superseded by this correction.


## PR #266 current exact-head verification — 2026-12-31

- Current branch head `388afc19d0fb821a649169493c26270360854ea2`: **12/12 GitHub Actions workflows PASS; 0 failures; 0 pending** after the security-audit documentation correction. Build, owner registration/trial PostgreSQL, Owner Admin Edge Function, subscription status UI, backup, stock transfer, inventory permissions, branch/business/support RLS, voucher expiry and offline reconciliation all passed.
- PR #266 remains Draft/unmerged. No trusted platform-admin claim, Edge Function, device secret, invitation redirect, payment, subscription or shop status was activated in production.
- The production membership RLS false-positive is formally corrected above: catalog confirms scoped policies and enabled RLS. The only outstanding Auth advisor warning in this audit is leaked-password protection being disabled; enabling it requires a separate owner-approved Auth configuration change.

## Manual subscription payment cannot bypass shop suspension — 2026-12-31

- Found a release-blocking billing/control issue in the candidate approval RPC: it previously changed every paid shop to `active`, so approving a renewal could silently undo an explicit platform-admin suspension.
- Updated the candidate migration so payment approval preserves the existing future paid-period end for any subscription state, but keeps `suspended` status unchanged. A separate trusted platform-admin reactivation action remains required; the existing reactivation RPC restores only an unexpired entitlement.
- Updated Super Admin payment feedback so a successful payment on a suspended shop clearly says the payment was recorded and the shop remains suspended, rather than incorrectly claiming it is active.
- Added PostgreSQL regression coverage for a suspended shop with remaining paid time: a new cash payment must extend from the prior expiry and must not reactivate the shop. The Owner Registration/Payment PostgreSQL workflow passed on exact application commit `0b09077ef07f79287af00d263d4d3d86fc0a4bf9`.
- Candidate only: no production migration, subscription row, payment, shop status, secret, Edge Function or deployment was changed.
- Exact candidate commit `0b09077ef07f79287af00d263d4d3d86fc0a4bf9`: **12/12 GitHub Actions workflows PASS; 0 failures; 0 pending**, including the full disposable-PostgreSQL owner/payment/entitlement/device/suspension/provisioning sequence, Super Admin UI regression, Edge Function authorization/type checks, app build, Inventory permissions, offline POS reconciliation, branch-scoped RLS, support/business settings RLS, Cloud Stock Transfer and Backup.
- Current PR #266 branch head after this documentation-only update is recorded separately; no application code changed after the tested commit. PR remains Draft/open/unmerged and all production rollout gates remain unchanged.

## Platform Admin payment approval session lookup fix — 2026-12-31

- Fixed a runtime ReferenceError in the manual payment approval UI: the handler referenced `getCurrentSession()` without importing/defining it. It now uses the already imported `getCurrentUserId()` helper, matching the existing pending-payment recovery identity check.
- Application commit: `d7df182fb9e69f15a656d6d8b8a7f1983c1b0a45` on PR #266 branch.
- No payment was approved, no subscription/shop state or production data was changed, and no checks were rerun per owner instruction. This targeted fix is unverified; do not treat the payment workflow as shop-ready until exercised with a trusted platform-admin account.


- Added a regression test for the payment-session helper lookup in `tests/platformAdminRefreshRace.test.js`; test source commit: `b29dc8ea1d703c5d37c35e167708a0cc884ca3f5`. Test was added but not executed, per owner instruction.


## Owner / Platform Admin exact-head verification refresh — 2026-12-31

- Current PR #266 head: `69df2a29385f62134cd8841cf331ce6a0e7f866b`; base main: `28dd0a2d2f7ebc5c39267c5dd872b6404b7954a7`; compare reports 147 commits ahead, 0 behind.
- GitHub Actions at this exact head: **13/13 completed successfully**, including owner registration/trial PostgreSQL, Platform Admin Edge Function, subscription-status UI, build, offline POS reconciliation and shared regression workflows.
- The current head includes the `getCurrentUserId()` payment-approval fix and its regression test; these checks now cover that exact head.
- This is isolated candidate verification, not production rollout. The project-owner platform-admin claim, `DEVICE_TOKEN_SECRET`, ordered migration reconciliation and live Auth/Edge/real-shop acceptance remain outstanding. No production schema/Auth/secrets/payment/subscription/device state or paid resources changed.


## Platform Admin current-head verification — 2026-12-31

- Current PR #266 head `b6ff0fb011c3cea5ebe6e157bc1ae2ef8da8779e`: **13/13 GitHub Actions checks completed successfully; 0 failures; 0 pending**.
- This exact head includes the payment-approval current-user lookup fix and its regression test, owner registration/trial and subscription controls, guarded Platform Admin Edge Functions, shop suspension/reactivation, device licensing/session-token work and associated PostgreSQL authorization/entitlement checks.
- PR #266 remains Draft/open/unmerged. Trusted first Platform Admin `app_metadata` claim and server-only `DEVICE_TOKEN_SECRET` remain owner-controlled setup gates. Candidate migrations and Edge Functions are not deployed; live Auth invite/confirmation, payment evidence/refund and real commercial entitlement acceptance remain outstanding.
- No production schema/Auth/users/subscriptions/payments/device records, secrets, Edge Functions or paid resources were changed. Shop-ready is not declared.

## Staff invitation acceptance integrated with Owner Registration — 2027-01-01

- Ported the staff invitation/recovery callback and password-setup flow into the Owner Registration / Platform Admin branch as well as the POS integration branch. This keeps the email-invite flow intact regardless of which candidate branch is reviewed or merged first.
- Invited staff are shown their verified email as read-only, must choose and confirm an 8–128 character password, and only then proceed through the normal business membership and device-licensing session setup. Invitation/recovery tokens are held in memory until password update and successful session establishment; the URL hash is cleared after success.
- Added parser and invitation acceptance regression tests to this branch.
- Latest code/test head: `2957ff74481bd7b99f84594b8a154f411265b98a`. Exact-head GitHub Actions matrix: 13 checks created; all queued at this checkpoint, no failures reported yet. This is pending, not a pass claim.
- No production Auth users, invitations, device licenses, Edge Functions, migrations, secrets, payment/subscription records or paid services changed. Live email delivery, redirect allowlist, device-secret configuration and protected migration rollout remain owner-controlled release gates.

## Staff invitation password setup exact-head verification — 2027-01-01

- Exact application/test head `2957ff74481bd7b99f84594b8a154f411265b98a`: **13/13 GitHub Actions checks PASS, 0 failures, 0 pending**.
- The exact-head matrix includes owner registration/trial PostgreSQL, Platform Admin Edge Function checks, subscription UI, build + Node regression suite (including staff invitation parser/password setup tests), inventory permissions, financial RLS, support tickets, cloud stock transfer/backup and voucher expiry.
- Latest PR head at this checkpoint: `f90418f7875ba64d2cb95fffc64ee4d03dfe1b79` (documentation-only checkpoint follows tested application code). PR #266 remains Draft/unmerged.
- Invitation email delivery and redirect allowlist are not verified against live Supabase Auth. Staff password setup code is candidate-only until the protected release sequence, trusted Platform Admin bootstrap, device secret and ordered migrations are owner-approved. No production Auth users, invitations, device licenses, Edge Functions, migrations, secrets, payment/subscription data or paid services changed.

## Staff invitation owner setup runbook — 2027-01-01

- Added `supabase/docs/STAFF_INVITATION_SETUP.md` to document the owner-controlled Auth Site URL / redirect allowlist, `STAFF_INVITE_REDIRECT_URL`, free existing email-delivery verification, least-privilege invitation steps and required real staff acceptance checks.
- Documentation only. It does not change Supabase Auth settings, Edge Function secrets, email delivery, users, invitations, branch memberships or production data. No paid provider or service was enabled.

## Device enrollment rollback on token-storage failure — 2027-01-01

- Closed a device-license slot leak: when a new installation was activated but its server-issued session-token hash could not be saved, the unused slot could remain occupied and block the shop's next device.
- The endpoint now attempts to deactivate only a newly allocated slot (`reused === false`) when token persistence fails. Existing shared-browser slots are never released by this rollback path. Unknown activation state fails safe and does not revoke a slot. A cleanup failure is logged and the response directs the shop administrator to check the remaining slot.
- Added Deno regression coverage for new-slot rollback, existing shared-slot preservation and unknown activation state. The owner-admin Edge Function workflow passed and executed the new helper test plus endpoint type-check.
- Code commits: `d0540a1d7f9932dec42a76d1d74b3d0ea79fbe30`, `f6f88cc7620d6294e76804a45cbd4f35fcd88659`; regression test: `8862a46ef5b20e034eaa1f7c505441fd81592e14`.
- Exact application/test head `8862a46ef5b20e034eaa1f7c505441fd81592e14`: **13/13 GitHub Actions checks PASS, 0 failures, 0 pending**, including owner-registration PostgreSQL, Platform Admin Edge Function + device-token Deno tests, subscription UI, build, inventory, RLS, offline reconciliation, backup, stock transfer and voucher-expiry checks.
- PR #266 remains Draft/unmerged. No production device activation, token, subscription/payment record, migration, Edge Function, Auth setting, secret or paid service was changed. The owner-controlled Platform Admin claim, `DEVICE_TOKEN_SECRET`, ordered migration review and live acceptance gates remain outstanding.


## Legacy shop entitlement preserved through platform suspension — 2026-12-31

- Release review found that the subscription entitlement trigger cleared `legacy_grandfathered` whenever a shop status changed away from `active`. That included the reversible `suspended` state, so reactivating an older grandfathered shop would incorrectly return it as `expired`.
- Corrected the candidate migration so suspension preserves the grandfathered marker; it is cleared only when entitlement is explicitly expired/cancelled/trialing or a paid period is recorded. Reactivation therefore restores the existing legacy entitlement without adding trial or paid days.
- Added a PostgreSQL regression case covering legacy shop → suspend → verify grandfather marker preserved → reactivate → active. Existing trial/paid expiry, no-free-time, audit and authorization checks remain in the same integration test.
- Application/test commits: `96c55fb6c359d30a2be76ed319c7ff5ea40529ea` and `f83cecb38a87385551096e2ab8ce2e37e97c1751`.
- Exact-head GitHub Actions matrix for `f83cecb38a87385551096e2ab8ce2e37e97c1751`: **12/12 completed successfully**, including disposable PostgreSQL owner registration, payment, entitlement, device-token, suspension/reactivation and existing-owner provisioning tests; Platform Admin Edge Function tests/type-checks; subscription UI; build; RLS, inventory, backup, offline reconciliation, voucher and cloud stock-transfer checks.
- PR #266 remains Draft/open/unmerged. Candidate migrations/functions are not deployed. No production shop status, subscription/payment record, Auth user/claim, Edge Function, secret, operational data or paid service changed.


## Device session-token PostgreSQL test syntax correction — 2027-01-01

- Exact-head PR #266 run for `87630a1cb80e3adc7b2321afe013a4d48291f780` completed 11/12 workflows successfully. The sole failing job reached the device session-token PostgreSQL test after all preceding migrations, owner-registration, subscription-entitlement and device-slot tests passed.
- Isolated a malformed anonymous PL/pgSQL block delimiter in `supabase/tests/business_device_session_tokens.test.sql`: the block opened with `do $` and closed with `end $;` instead of a valid `$$` delimiter. Corrected only that test syntax; no production migration or application runtime code was changed by this fix.
- Test-only correction commit: `a6dd7d2510dc143489171f496aa964176d8a7788`. Exact-head CI has not yet been observed for this commit; do not count the PostgreSQL test as passing until the new run completes.
- PR #266 remains Draft/unmerged. PR #269 remains separately Draft; device-token client integration still needs a compatible shared integration head and end-to-end owner/staff login + POS/inventory write acceptance. No production schema, Auth, shop data, Edge Function, secrets, device records, payments or paid services were changed.


## Device-token PostgreSQL test delimiter follow-up — 2027-01-01

- The first syntax-correction commit did not alter the malformed delimiter because the replacement string collapsed the dollar pair; the exact-head rerun correctly remained failed at line 66 with `syntax error at or near "$"`.
- Applied the actual literal delimiter correction (`do $$` / `end $$;`) to `supabase/tests/business_device_session_tokens.test.sql`.
- Actual corrected test commit: `a876b427ed166d0c9dd8a069841820e5e0f12bd0`. Exact-head CI is now required; no pass is claimed until the workflow completes. Previous `a6dd7d2510dc143489171f496aa964176d8a7788` was a no-op for this file and must not be treated as the correction.
