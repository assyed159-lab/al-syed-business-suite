# Branch Child-Table Isolation Design

Status: review/design only. No live Supabase schema or RLS policy has been changed.

## Why this matters

The branch policy migration currently protects the seven operational parent tables: products, sales, purchases, customers, expenses, suppliers and cash_register_transactions. Transactional child tables such as sale_items, purchase_items and supplier_payments need equivalent branch isolation. Business-level RLS alone is not sufficient when a user is assigned to only one branch.

## Safe policy pattern

For each child table, authorize through its parent row rather than trusting a client-supplied business_id or branch_id:

- sale_items: resolve the referenced sales row and require `has_branch_access(parent.business_id, parent.branch_id, action)`.
- purchase_items: resolve the referenced purchases row and require the same check against that purchase's business and branch.
- supplier_payments: resolve the supplier/payment parent relationship using the verified schema and require access to the owning branch.
- Any future return, exchange, credit-redemption, stock-transfer or payment-history table must follow the same parent ownership rule or carry a composite (branch_id, business_id) foreign key validated against branches.

Use restrictive policies for SELECT/INSERT/UPDATE/DELETE so they intersect with existing business-member policies. INSERT checks must verify the parent exists and belongs to an authorized branch. UPDATE must check both the old row's parent (USING) and the new row's parent (WITH CHECK) to prevent moving a child record across branches. DELETE must authorize against the existing parent.

## Do not copy SQL before schema inspection

Exact FK column names, parent keys, and any existing child-table policies must be read from the live schema. Repository migrations are not proof that they were applied. The existing read-only diagnostic is:

`supabase/diagnostics/inspect_branch_child_table_security.sql`

Run it against a staging/live database and preserve its output before drafting executable RLS migrations. In particular verify:
- exact foreign-key columns and whether they include business_id;
- whether each child table has RLS enabled and forced;
- every permissive and restrictive policy, including policies not created by this repository;
- grants to anon/authenticated/service_role;
- triggers and security-definer functions;
- whether parent rows can be updated or deleted while children remain.

## Current risk register

1. A branch-scoped parent may still expose child rows through broad business-level policies if the child table does not enforce parent-branch access.
2. Cash register branch_id is added as nullable by the branch foundation migration. The app UI requires a selected branch, but DB-level nullability must be verified and eventually closed after a safe backfill.
3. Existing generic action keys (view/create/edit/delete) are not module-specific. A user with create permission may receive broader create capability than intended unless RPCs add module/action checks.
4. Staff invitation currently creates branch_memberships, while the login membership resolver also requires business_members and business_group_members. Do not deploy invitations as production-ready until that contract is reconciled.
5. POS, purchases, returns, supplier payments and customer collections still use browser-local writes and are not one atomic cloud transaction.

## Acceptance tests

- A staff user assigned to Branch A cannot SELECT, INSERT, UPDATE or DELETE child rows belonging to Branch B.
- A child INSERT cannot reference a parent in another business or branch.
- An UPDATE cannot re-parent an existing child row to another branch.
- Parent deletion/cascade behavior does not bypass authorization or leave orphaned financial records.
- Business admins retain intended cross-branch access.
- Existing business membership policies and new restrictive branch policies compose as expected.
- Anonymous users cannot inspect child records or invoke authorization helpers.
- All denied operations are tested with real authenticated users in staging, not inferred from React UI visibility.

## Rollout gates

1. Capture the current schema and policy diagnostics.
2. Resolve any existing orphaned or cross-business child rows.
3. Confirm all operational parent records have a non-null valid branch.
4. Draft and test child policies on a staging copy.
5. Test normal staff, manager, business admin and anonymous access.
6. Only then schedule a reviewed production migration with a rollback plan.
