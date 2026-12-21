# Legacy Recovery Schema Audit

**Date:** 2026-12-21  
**Branch:** `integration/subscription-licensing-review`  
**Purpose:** Record legacy code remnants, archive-analysis assumptions and cloud targets. The old source files are not part of the active app and their relative storage imports do not resolve in the current repository tree; therefore their record shapes are code evidence only, not proof of a runnable historical producer or of every user's actual archive schema. This is a design/audit document, not an import implementation.

## Verified legacy archive sections

The current legacy archive stores namespaced browser-storage entries as JSON strings. The inspected legacy local-only code confirms these sections:

| Legacy key | Verified source | Verified record shape | Proposed cloud target |
|---|---|---|---|
| `alsyed_suite_products` | legacy code remnants: root `Sales.jsx` and deeply nested `Inventory.jsx`; neither is active and each references a missing relative `storage.js` import target in this tree | Code mentions `id`, `name`, `code`, `category`, `purchase`, `sale`, `quantity`; actual persisted archive shape is not runtime-verified | Candidate `products` plus `product_categories`; not import-approved |
| `alsyed_suite_customers` | legacy code remnant: root `Sales.jsx`; not active and its relative `storage.js` import target is missing | Code reads `id` or `_id`, `name`, `phone`, `address`, `membership`; actual persisted archive shape is not runtime-verified | Candidate `customers`; not import-approved |
| `alsyed_suite_sales` | legacy code remnant: root `Sales.jsx`; not active and its relative `storage.js` import target is missing | Code mentions header `id`, `customer`, `customerId`, `customerPhone`, `customerAddress`, `customerMembership`, `items`, `subtotal`, `discount`, `total`, `cost`, `profit`, `received`, `remaining`, `change`, `date`, `createdAt`; item `name`, `code`, `price`, `purchasePrice`, `quantity`, `discount`, `total`, `cost`, `profit`; actual persisted archive shape is not runtime-verified | Candidate `sales` and `sale_items`; payment history requires a separately reviewed policy |

These are the sections proven by the inspected legacy modules, **not** proof that every archive contains only these keys. Any other archive section remains unmapped until its actual producer and complete record shape are inspected.

## Current cloud mapping evidence

- Products are branch-scoped and read from `products` using `business_id` + `branch_id`; the current UI maps `purchase_price` to `purchase`, `sale_price` to `sale`, and reads `quantity`, `code`, `barcode`, `sku`, and `minimum_stock`.
- Cloud products require a valid business category row in `product_categories`; current product save RPC accepts a category UUID, not a free-text category.
- Customer rows are read using `business_id` + `branch_id`; current profile RPC validates name, phone, address, membership and notes, and accepts only Basic/Silver/Gold/Platinum membership values.
- Sales are read with nested `sale_items`; cloud sales use UUID identity, branch/business scope, invoice number, customer linkage, monetary totals and item snapshots. Current POS RPC expects each line to reference a real cloud `product_id`, not only a legacy product code.
- Current product and transaction writes are routed through authorized RPCs. The application does not expose a safe general-purpose legacy import RPC.
- Repository migrations are incremental and rely on the pre-existing base schema. The original full CREATE TABLE definitions for several base tables are not present in this branch's migration history; therefore this audit does not claim a complete constraint/column inventory.

## Required transformation and safety rules before any import

1. Verify the signed-in owner/admin, business ID and explicitly selected authorized branch on the server for every import operation.
2. Keep legacy IDs as source references only; generate new cloud UUIDs and persist an explicit source-to-cloud ID map.
3. Resolve product references from sale lines by a unique, unambiguous legacy code (and optionally a reviewed secondary match). Never guess if code is missing or ambiguous.
4. Convert free-text product categories into business-owned category rows only after validating duplicates and requiring owner review.
5. Validate all numeric fields, dates, strings, membership values, duplicate invoice numbers, duplicate product codes and customer phone conflicts before writes.
6. Treat the product quantity in the legacy products section as a stock snapshot. Do not replay historical sales against that quantity; doing so would double-decrement stock.
7. Do not assume legacy `received` equals the cloud `sales.received`: legacy records separately store tender received, remaining and change, while the cloud POS transaction computes applied receipt and change. Preserve source amounts and define an explicit historical-payment mapping before import.
8. Historical imports must not silently create cash-ledger movements or change live balances. Any accounting treatment for historical receipts/refunds needs a separately approved and tested policy.
9. Use a server-side, transaction-safe staging/import workflow with owner preview, duplicate decisions, idempotency, rollback and immutable source archive retention.
10. Never directly insert imported records from the browser into protected cloud tables, and never delete the original browser records/archive.

## Current disposition

**Preview only. No import code is authorized by this audit.** The exact base-table constraints, all possible legacy sections, and historical payment/cash treatment remain to be verified. Production Supabase, business records and deployment were not changed.


## Read-only live Supabase schema check (2026-12-21)

The connected production project's `information_schema`, constraints and indexes were inspected with SELECT-only queries. No SQL writes were executed.

### Relevant live columns and constraints

- `products`: UUID primary key; required `business_id`, `name`, `purchase_price`, `sale_price`, `quantity`, `is_active`, timestamps and `minimum_stock`; nullable `branch_id`, `category_id`, `code`, `barcode`, `sku`. Price and quantity checks exist. The category foreign key is business-composite.
- `product_categories`: UUID primary key; required `business_id` and `name`; unique category names per business, including a case/trim-insensitive unique index.
- `customers`: UUID primary key; required `business_id` and `name`; nullable `branch_id`, `phone`, `address`, `membership`, `notes`; `loyalty_points` defaults to zero. A branch/business composite foreign key exists. The customer profile RPC enforces normalized phone duplicate protection within the selected branch; no matching unique phone index was present in the inspected index list.
- `sales`: UUID primary key; required `business_id`, `invoice_number`, monetary totals and timestamps; nullable `branch_id`, `customer_id`, `customer_name`, `customer_phone`, `customer_address`, `notes`; unique `(business_id, invoice_number)`; business-scoped customer foreign key and branch/business foreign key.
- `sale_items`: UUID primary key; required `business_id`, `sale_id`, product name, quantity, unit price and line totals/cost/profit; nullable `product_id` and `product_code`; return quantity constrained not to exceed quantity. Foreign keys scope sale and product references to the same business.
- `sale_payments`: UUID primary key; requires business, sale, entry type, amount, payment method, idempotency key and receiver; unique idempotency key per business.
- `cash_ledger_entries`: UUID primary key; requires business, branch, entry type, direction, positive amount, payment method, source table/source ID, idempotency key and creator; branch/business composite foreign key and unique idempotency key per business.
- `stock_movements`: UUID primary key; requires business, branch, movement type, previous/change/new quantities, reason, idempotency key and creator; quantity-math and movement-type checks, unique idempotency key per business.

### Live indexes / grants that affect import design

- Product code is unique per business (nonempty), not per branch; barcode and SKU are also unique per business (case-insensitive).
- Category name is unique per business (case/trim-insensitive).
- Invoice number is unique per business.
- Customer phone is not protected by a unique index in the inspected indexes; current customer RPC handles duplicate checks under an advisory lock.
- Authenticated clients have SELECT-only grants on products, customers, sales, sale_items, sale_payments, stock_movements and cash_ledger_entries. Product categories currently have SELECT/INSERT/UPDATE/DELETE grants, with access still governed by RLS and category RPC/admin rules.
- Although `branch_id` is nullable on products, customers and sales in the current schema, recovery must require a verified explicit target branch and must not create unassigned records.

### Updated design implications

- The import path cannot simply reuse ordinary POS checkout: that path decrements stock and creates live receipt/cash-ledger events. Historical recovery must preserve the historical sale snapshot without silently replaying current stock or altering today's cash balances.
- Product code matches must be unique within the business. If any duplicate or missing code prevents deterministic sale-line mapping, the sale must be held for owner review.
- Old customer IDs and invoice IDs are not cloud UUIDs. New cloud UUIDs and an immutable source-ID mapping are required; invoice number conflicts must be previewed before commit.
- Because client grants are read-only on the core financial/inventory tables, a secure server-side, owner-authorized RPC is required for any future write. It must validate the branch/business pair, apply all rows transactionally and remain idempotent.
- This was a read-only schema inspection of the live Supabase project. No tables, rows, grants, policies, settings or migration history were changed.


## Local-only archive data quality analysis (2026-12-21)

The owner-facing archive preview now performs a deeper, local-only quality analysis for the three legacy sections whose source shapes have been verified:

- Products: object shape, name/code/category, non-negative purchase/sale/stock values, whole-number stock, duplicate legacy IDs and duplicate product codes.
- Customers: object shape, required name, legacy ID duplicates, phone data type and membership values that may need mapping.
- Sales: invoice/source ID duplicates, date validity, monetary field validity, non-empty item lists, item name/code/quantity/prices, unique product-code resolution, and optional customer-ID linkage.
- Historical profit may be negative; a loss-making sale is valid and is not incorrectly rejected.
- Any other namespaced archive section is reported as **unmapped**. Its meaning is never guessed and it is not considered import-ready.
- Invalid section JSON or non-array known sections are reported as blocking findings.
- The UI displays supported/unmapped sections, blocking findings and owner-review warnings. It still does not upload, stage, import, assign a business/branch, or modify local/cloud data.

A further backup-safety issue was identified during the active storage audit: the business-scoped settings cache uses the prefix `alsyed_suite_business_settings_`. It is a cloud-derived cache, not a business record, so it is now excluded from both normal local backups and unassigned legacy recovery archives. A regression test covers this exclusion.

### Files and commits
- `src/legacyRecoveryAnalysis.js` — local-only archive analysis utility.
- `tests/legacyRecoveryAnalysis.test.js` — known-good mappings, duplicate product codes, unresolved sale product references, unmapped sections, malformed shapes and negative historical profit tests.
- `src/Backup.jsx` — displays the data-quality findings alongside the existing archive preview.
- `src/backupUtils.js` and `src/backupUtils.test.js` — exclude business-scoped settings cache from backup/recovery export and test it.
- Implementation commits: `f2da270a12b2f2cf51e35be6371a1a05ef0e2d0b`, `ce2f9064e7adcd70b8d413016977e69e0de3be7e`, `3748da2d99691069a16ea4002908e7148ec0eba6`, `35fba658abb924e03eb3796f0c6f4f9bece987e9`, `e0a88cac849ca7716ca5b7d8872da5d9c0775417`, `4ad95f8dc2e859e631b6e1e8ed2310b02e37cb48`.
- GitHub Actions for the current implementation head are still running/queued at the time of this audit update. Two checks have completed successfully (Edge Function type check and Business Settings PostgreSQL RLS); remaining checks are pending/in progress. Do not report the entire suite passed until all eight complete successfully.
- No production SQL, data, settings, deployment or merge was performed.


## Secure staging/import architecture design (2026-12-21)

A separate design document now records the proposed owner-authorized staging and transactional import architecture:

- `docs/legacy-recovery-staging-design.md`
- Stage/analyze/resolve/commit lifecycle; server-side revalidation; explicit business + active branch; parent-group owner authorization; private staging and audit tables; digest/revision-bound previews; idempotency and row locks; transaction rollback.
- Product/category/customer/sale mappings and conflicts are specified. Historical sale import is kept separate from POS, stock decrements, sale-payment and cash-ledger activity.
- The first release must not fabricate historical cash receipts or customer credits. Payment semantics remain a blocker pending explicit accounting policy.
- Required disposable PostgreSQL negative, concurrency, duplicate, rollback and cross-tenant tests are listed.
- **No operational import code is enabled.** Existing local archive preview remains the only recovery feature until the full test matrix passes and production deployment is separately approved.

Additional production catalog evidence (SELECT-only):
- `sales` contains invoice number, customer snapshots, sale date, subtotal, discount, total, received, remaining, change amount, cost, profit, payment method, branch and voucher/loyalty fields.
- `sale_items` stores product snapshots and optional product UUID, quantity, unit price, purchase price, discount, line total/cost/profit and returned quantity.
- `sale_payments` requires entry type, amount, payment method, idempotency key and receiver. It is therefore not safe to manufacture historical payment events from the legacy aggregate `received` value without proving method/receiver semantics.
- The only non-internal trigger found on the inspected inventory/sales/customer tables was `products_capture_stock_movement`, an AFTER UPDATE OF quantity trigger. New product inserts do not fire it; any update-existing-product path would need special handling and must be tested to avoid false stock movement.
- These observations came from read-only production catalog queries; no production schema or data changed.


## Full repository legacy producer inventory (2026-12-21)

A recursive Git tree inspection of the current integration branch found 231 files. The active entry point is `src/main.jsx` → `src/App.jsx`; the active app uses authenticated Supabase loaders/RPCs for operational records.

Legacy remnants found:
- Root `Sales.jsx` contains calls to `getData("products")`, `getData("customers")`, `getData("sales")` and `saveData`, but imports `./storage.js`; no root `storage.js` exists in the current repository tree. It is not imported by the active app.
- `src/src/src/src/src/Inventory.jsx` contains product `getData/saveData` calls but imports a same-directory `./storage.js` that is not present at that path. It is not imported by the active app.
- `src/src/src/src/storage.js` is a separate orphaned storage helper; no active module imports it.
- `src/src/App.jsx` is also orphaned and not imported by the active `src/main.jsx` entry.
- No other legacy producer module was identified in the current 231-file tree. The current archive collector still captures all eligible `alsyed_suite_*` keys (except protected/device/branch/cache exclusions), so archives may contain data created by older versions not represented by runnable code in this repository.

**Consequence:** the three-section analyzer is a cautious provisional validator for code-evidenced shapes, not proof that a real user's archive fully matches them. Unknown keys must remain unmapped; no import mapping can be enabled until an actual owner-supplied archive has been reviewed and its fields reconciled against historical source/version evidence. Do not silently assume these three keys are exhaustive.
