# Legacy Recovery Staging and Import — Secure Design

**Status:** Design only; no staging/import code is enabled.  
**Branch:** `integration/subscription-licensing-review`  
**Evidence date:** 2026-12-21  
**Production safety:** This design was prepared from repository inspection and SELECT-only production catalog queries. No production DDL, grants, policies, settings or business records were changed.

## 1. Non-negotiable safety model

The legacy recovery archive is untrusted, unassigned browser data. The browser must never write legacy records directly to operational tables. Recovery is an owner-controlled, server-side workflow with an immutable source archive, explicit business and branch selection, a server-generated preview, a separately confirmed commit, idempotency and a single PostgreSQL transaction.

The system must not:
- infer the target business or branch from the current UI selection;
- trust the browser's validation result, record counts, target IDs or proposed mappings;
- replay historical sales through normal POS checkout;
- create today's cash-ledger entries or stock decrements for old sales;
- overwrite, merge or delete existing products/customers automatically;
- silently convert unknown legacy sections;
- delete the original browser records or archive after import.

## 2. Proposed lifecycle

1. **Local review:** existing `validateLegacyRecoveryArchive` and `analyzeLegacyRecoveryArchive` remain a convenience preview only.
2. **Stage:** authenticated owner uploads the archive to a server RPC with an explicitly selected business and active branch. Server re-validates archive format, key allow-list, JSON size, supported section shapes and ownership. Server stores the original payload and its server-computed digest in a private staging table. No operational records are written.
3. **Analyze:** server recomputes all validation and duplicate checks from the stored archive and live business records. It returns immutable counts, blockers, warnings, and explicit unresolved mappings. Client findings are never authoritative.
4. **Resolve:** owner reviews product/category/customer/invoice conflicts and confirms each permitted mapping. Ambiguous or unknown data stays blocked. Any change to the archive or mapping invalidates the previous preview token/digest.
5. **Commit:** owner submits the exact staged ID, server preview revision/digest, explicit business and branch IDs, mapping decisions and a one-time idempotency key. Server rechecks ownership, active branch, subscription entitlement, archive digest and all conflicts. It then imports within one database transaction.
6. **Verify:** server records imported row IDs and source-to-cloud ID maps in the recovery run; it returns a durable summary. A repeated commit with the same idempotency key returns the original result without creating duplicates.
7. **Retain:** staged source archive and audit record remain available to the owner for review/retention period. No local browser source data is removed.

## 3. Server-side authorization

- Require a valid `auth.uid()`; reject anonymous and service-role bypass through the public owner RPC.
- Require the caller to be the **owner of the parent business group** associated with the target business (join `businesses.group_id` to `business_group_members` where `user_id = auth.uid()` and `role = 'owner'`). A branch staff account or ordinary business admin must not be sufficient for recovery.
- Require the target branch to exist, be active, and belong to the exact target business. Never accept a business/branch pair that does not match.
- Recheck authorization on every stage, analyze, resolve and commit request; do not rely on a prior client session snapshot.
- Keep direct table privileges revoked from `anon` and `authenticated`. Use narrowly granted SECURITY DEFINER RPCs with `SET search_path = ''`, fully qualified object names, explicit caller checks and exact execute grants. Do not expose service-role credentials to the browser.
- Ensure entitlement checks and subscription-expiry exceptions are deliberate. If a recovery-only exception is required for expired businesses, design and test it explicitly rather than bypassing all subscription guards.
- Audit every stage and commit with `auth.uid()`, business, branch, stage ID, digest, timestamps and outcome.

## 4. Proposed staging and audit records

A future migration may add private tables similar to:

### `legacy_recovery_stages`
- `id uuid primary key`
- `business_id uuid not null`, `branch_id uuid not null`
- `created_by uuid not null`
- `source_format text not null`, `source_version integer not null`
- `source_digest text not null`
- `source_archive jsonb not null` (or private Storage object plus immutable object key if archive-size/storage limits require it)
- `status text not null` (staged, analyzed, awaiting_owner_review, ready, imported, rejected, expired)
- `analysis jsonb`, `analysis_revision integer`
- `created_at`, `updated_at`, `expires_at`
- Unique idempotency constraint for the same business + source digest, so retrying upload cannot create parallel recovery jobs.

### `legacy_recovery_runs`
- Stage ID, business/branch IDs, caller, source digest, mapping/decision digest, idempotency key, status, imported counts, result JSON, timestamps.
- Unique `(business_id, idempotency_key)`; store source-to-cloud ID maps and per-section results.
- A failed database transaction must leave no partial operational rows. The run can be marked failed only through a separate transaction-safe failure/audit path that does not pretend the import succeeded.

Both tables should have RLS enabled, no direct client writes, and no broad direct reads. Owner-only read RPCs must scope through the same parent-group owner relationship. Define a short, documented retention policy for abandoned stages; do not delete completed source archives until the owner-approved retention policy says so.

## 5. Data mapping rules

### Products and categories
- Create/reuse categories only after normalized name conflict checks within the target business. Never silently merge differently named categories.
- Generate new cloud UUIDs; preserve legacy IDs only in source maps.
- Products require unique non-empty code within the business under current unique indexes. Barcode/SKU conflicts also block.
- Assign every imported product to the explicit target branch and target business.
- Legacy quantity is a current stock snapshot, not a sequence of old sale movements. For new product rows it can be inserted as the initial quantity in the same import transaction. Do not replay old sales against it.
- Production currently has an AFTER UPDATE quantity trigger that captures stock movements; INSERT does not fire that trigger. The future import must still explicitly record the opening-stock provenance in the recovery audit, and tests must prove no duplicate/incorrect stock movement occurs if implementation later updates an existing product (prefer blocking existing product quantity overwrite).

### Customers
- Generate new cloud UUIDs and retain legacy `id`/`_id` in the source map.
- Normalize and compare phone numbers using the same rules as the current customer profile RPC. Phone conflicts must be shown to the owner; never merge two people automatically.
- Keep membership only when it maps to supported Basic/Silver/Gold/Platinum values; unknown values require owner decision.
- Assign the customer to the explicit target branch.

### Historical sales and sale items
- Generate new sale and sale-item UUIDs; retain legacy sale IDs as source references.
- Preserve invoice/source IDs only after validating length/format and checking business-wide invoice-number uniqueness. A collision is a blocking conflict requiring a deliberate owner choice; never append random suffixes silently.
- Parse dates deterministically. Ambiguous locale dates require owner review; do not rely on permissive JavaScript date parsing.
- Resolve sale lines to products only by unique, verified legacy product-code mapping. If product linkage cannot be proven, keep the sale blocked unless a separately designed owner-approved snapshot-only path is implemented.
- Store historical item snapshots (name, code, quantity, unit price, purchase price, discount, line total/cost/profit) without invoking POS checkout or decrementing stock.
- Validate line and header arithmetic within a documented currency rounding tolerance. Historical negative profit is valid.
- Cloud POS semantics were verified from the live `commit_pos_sale` definition: it stores `sales.received = min(tender, total)` (applied amount), stores `change_amount = max(tender - total, 0)`, and creates `sale_payments` plus a cash-ledger entry for the applied receipt. Legacy local sales can store tender received and require subtracting change. For import, derive applied amount as `total - remaining`; require it to agree with legacy `received - change` within the currency rounding tolerance, otherwise block for owner review. Preserve original tender/change in the immutable source archive and sale notes. Store the applied amount in cloud `sales.received` and preserve the historical change amount in `sales.change_amount` only if the import-specific report path treats cloud amounts as already applied.
- The current cloud sales loader exposes `cloudSaleId` and payment history. Invoice UI explicitly supports an 'Earlier Received (no payment detail)' amount, while the Reports page separately labels the authoritative cloud cash ledger and says legacy reconstruction is not included. This supports a safe historical invoice snapshot with applied received amount but no synthetic payment/ledger rows.
- Do not create `sale_payments` or `cash_ledger_entries` for imported historical invoices. Mark payment method as unverified (e.g. `other`) and record source payment-method text in recovery audit/notes. Do not create customer credits from `remaining` without a separately approved accounting mapping.
- Do not create customer credits/store-credit transactions from `remaining` without a separately approved accounting mapping.

## 6. Idempotency, concurrency and rollback

- Server computes a digest of the canonical archive and a separate digest of owner mapping decisions.
- Lock the stage row and target business during commit; recheck stage status, branch active state, subscription, source digest, mapping revision and idempotency key inside the transaction.
- Enforce unique source references for each imported section under the recovery run. A second import attempt must return the original completed result.
- Recheck product code/barcode/SKU, category name, customer phone, invoice number and source ID conflicts immediately before insert, not only during preview.
- Any error rolls back all operational inserts, ID maps and completed status updates in that transaction. Do not use client-side sequences of REST inserts.
- A staged archive may be re-analyzed after live data changes; its previous owner preview must become stale when conflict state or mapping revision changes.

## 7. Required tests before implementation can be enabled

Use a disposable PostgreSQL fixture with no production credentials or data. Cover:
- anonymous caller, staff caller, non-owner business admin, wrong group owner and valid group owner;
- cross-business business/branch pair, inactive branch, revoked owner membership and expired subscription;
- invalid format/version, protected key, unknown section, malformed JSON, oversized archive and forged client preview;
- duplicate archive digest, duplicate stage, duplicate idempotency key, concurrent commit and retry after success;
- duplicate product code/barcode/SKU, category conflict, customer phone conflict, invoice conflict, missing product mapping, ambiguous date and invalid arithmetic;
- historical sale import leaves stock unchanged, creates no cash ledger entries, and creates no sale-payment entries until the explicit payment policy is approved;
- deliberate failure after each insertion phase rolls back all operational rows and maps;
- owner can read only their own group/business stages; other businesses and staff cannot read or mutate them;
- source archive and local records remain intact after success.

## 8. Implementation gate / current decision

**Do not implement the operational import RPC yet.** The current evidence supports the architecture above, but the complete legacy producer inventory and full transaction semantics are not yet proven. In particular:
- only code remnants for products, customers and sales have been identified; their relative storage imports are missing in the current tree, so the actual historical producer/runtime schema is not verified and a real archive has not yet been reconciled;
- historical payment/tender and customer-balance accounting policy is unresolved;
- the complete cloud constraints and triggers for every proposed import field must be rechecked in a disposable schema;
- the staging retention and owner-only recovery access policy needs a tested migration.

The existing feature must remain preview-only until all tests in section 7 pass. Production deployment requires separate explicit owner approval.


## Verified current sales/read-model compatibility (2026-12-21)

- Live `commit_pos_sale` uses `v_applied := least(v_received, v_total)` and `v_change := greatest(v_received - v_total, 0)`; it stores applied receipt in `sales.received`, stores `change_amount`, and writes `sale_payments` plus `cash_ledger_entries` for an actual new POS receipt.
- Active `getCloudBranchSales` returns `cloudSaleId`, `paymentHistory`, applied `received`, `remaining` and `change`.
- Active invoice UI has a separate "Earlier Received (no payment detail)" display for applied amounts not represented by payment-history rows. Reports separately identify the authoritative posted cash ledger and do not reconstruct that ledger from local history.
- This means a future historical invoice import can preserve the applied amount in `sales.received` without manufacturing a receipt event or cash-ledger movement. Original tender/change and unknown payment-method labels must remain source-audit data; no payment event should be invented.
- During this compatibility review, a report edge case was found: `calculateReceivedForPeriod` subtracts change from all sale records, although cloud POS has already stored the applied amount. When a cloud invoice has no payment-history rows, this can understate the historical applied receipt. Updated `src/paymentReportUtils.js` to deduct change only for legacy local records (cloud sales are identified by `cloudSaleId`), with regression tests for cloud invoices both with and without payment details. All eight required PR workflows for test commit `a6c5b0001354d97f21660c0abe7f52cfdc73cc97` completed successfully, including the Build workflow's full `npm test` and `npm run build`.


## Additional implementation blocker — legacy producer provenance

The current recursive repository tree contains 231 files. Only the active `src/main.jsx` → `src/App.jsx` app is operational. Root `Sales.jsx`, deeply nested `Inventory.jsx`, nested `src/src/App.jsx` and nested `storage.js` are orphaned. Both old component files refer to a relative `storage.js` import that is absent at the expected path. They provide clues about legacy field names but do not prove how an actual customer's archive was produced or that every archived section follows those shapes.

Therefore, the client-side three-section analyzer is provisional only. A real owner-provided archive must be reconciled against its actual key names and record shapes before server validation/mapping can be finalized. Unknown sections must remain unmapped and block import. No import path should infer that the three code-evidenced keys are exhaustive.
