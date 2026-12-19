# Cloud migration and authorization gap review

Review date: 2026-12-18
Scope: repository migrations, current Supabase client, and cloud transaction acceptance criteria.
This is a source-level review only. No live Supabase connection or schema inspection was performed.

## Confirmed repository facts

1. The branch foundation migration creates `branches`, adds nullable `branch_id` columns to operational parent tables, backfills existing rows to a default branch, adds composite branch/business foreign keys, and adds branch indexes.
2. The branch membership migration stores a JSON object of permission flags and defines `has_branch_access(business_id, branch_id, permission)`.
3. The operational RLS migration applies generic `view`, `create`, `edit`, and `delete` checks to seven parent tables: products, sales, purchases, customers, expenses, suppliers, and cash-register transactions.
4. The app's staff permission design now specifies module/action keys such as `sales.create`, `inventory.adjust_stock`, and `cash_register.approve`. These keys are not yet enforced by the generic parent-table policies.
5. The POS and purchase screens still use branch-local browser storage for their operational writes; the client helper's Supabase coverage does not implement transactional sale or purchase persistence.
6. The login profile resolver requires one business membership and one group membership. The staff invitation function's documented behavior only creates an Auth invite and a branch assignment; it does not satisfy that login contract by itself.
7. Child tables `sale_items`, `purchase_items`, and `supplier_payments` need separately verified branch-aware authorization. Parent table policies do not automatically secure child table queries.

## Important migration review notes

- Migration 002's `branch_id` columns are nullable. This can be a deliberate rollout compatibility choice, but cloud RPCs must reject null branch IDs for branch-scoped operational writes. Before tightening to NOT NULL, inspect every existing row and resolve records without a branch.
- Migration 002 backfills existing records to each business's default branch. This is an assumption about legacy data ownership; verify it against actual business and branch records before applying to production.
- Migration 004 uses the same generic permission labels across modules. It cannot by itself enforce the proposed module/action grants. Do not represent the current RLS as granular staff permissions.
- Migration 004's restrictive policies only cover the seven named parent tables. They are not a complete operational security perimeter.
- The current client-side checkout must not be switched to direct table writes as a shortcut. Use trusted transactional database functions with server-derived identity, permission checks, stock row locks, voucher validation, and idempotency.

## Required implementation gates, in order

### Gate A — verify live schema
Run the existing read-only diagnostics against the intended Supabase project and save the results securely. Confirm exact columns, constraints, indexes, RLS policies, triggers, and function signatures for:
- businesses, business_members, business_group_members, branches, branch_memberships
- products, sales, sale_items, customers, vouchers
- purchases, purchase_items, suppliers, supplier_payments

Do not commit real customer data, auth records, tokens, or secrets into GitHub.

### Gate B — settle identity and permissions
- Define the canonical owner/business/group/branch membership relationship.
- Make invitations idempotent and do not send access invitations until all required membership rows can be created safely.
- Replace local PIN accounts with Auth-backed identities only after a tested migration path.
- Enforce explicit module/action grants in trusted database functions and RLS policies; missing grants deny access.
- Keep owner/admin bypass limited to a verified business-owner/admin database predicate.

### Gate C — transactional checkout and purchasing
- Add idempotency storage with a unique business-scoped key.
- Validate actor, business, branch, products, customer/supplier, voucher, and all submitted quantities/prices server-side.
- Lock stock rows in a deterministic product-ID order.
- Persist sale/purchase headers, line items, stock movements, voucher usage, and payment/dues in one database transaction.
- Return the committed transaction and authoritative totals to the client.
- Verify duplicate retries and concurrent final-unit checkout behavior.

### Gate D — safe data cutover
- Inventory browser-local records by business, branch, and record type.
- Provide a dry-run import with duplicate/conflict reporting.
- Preserve original local data and a restorable backup until reconciliation is approved.
- Enable cloud writes only after staging API authorization tests pass.

## Current status

No live database diagnostics have been run from this repository review. No SQL migration was applied. No invitation was sent. No POS cloud-write behavior was changed. This document records verified source-level gaps and the safe implementation sequence.
