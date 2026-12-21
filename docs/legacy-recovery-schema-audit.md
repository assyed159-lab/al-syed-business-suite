# Legacy Recovery Schema Audit

**Date:** 2026-12-21  
**Branch:** `integration/subscription-licensing-review`  
**Purpose:** Record only legacy data shapes and cloud targets that have been verified from repository source. This is a design/audit document, not an import implementation.

## Verified legacy archive sections

The current legacy archive stores namespaced browser-storage entries as JSON strings. The inspected legacy local-only code confirms these sections:

| Legacy key | Verified source | Verified record shape | Proposed cloud target |
|---|---|---|---|
| `alsyed_suite_products` | root `Sales.jsx`, orphaned `src/src/src/src/src/Inventory.jsx` | `id`, `name`, `code`, `category`, `purchase`, `sale`, `quantity`; values created as numeric purchase/sale/quantity | `products` plus `product_categories` |
| `alsyed_suite_customers` | root `Sales.jsx` | reads `id` or `_id`, `name`, `phone`, `address`, `membership`; optional values allowed by legacy UI | `customers` |
| `alsyed_suite_sales` | root `Sales.jsx` | header: `id`, `customer`, `customerId`, `customerPhone`, `customerAddress`, `customerMembership`, `items`, `subtotal`, `discount`, `total`, `cost`, `profit`, `received`, `remaining`, `change`, `date`, `createdAt`; item: `name`, `code`, `price`, `purchasePrice`, `quantity`, `discount`, `total`, `cost`, `profit` | `sales` and `sale_items`; payment history requires a separately reviewed policy |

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
