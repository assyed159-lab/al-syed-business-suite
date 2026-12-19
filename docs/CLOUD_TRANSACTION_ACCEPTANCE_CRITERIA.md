# Cloud transaction acceptance criteria

This checklist is a design gate for replacing the browser-local POS and Purchases persistence. It is not a claim that cloud checkout is implemented.

## Checkout transaction

A single trusted database transaction must:

1. Accept a client-generated idempotency key and reject duplicate completed submissions for the same business.
2. Derive the authenticated actor from `auth.uid()`; validate active business and branch membership.
3. Validate every cart product belongs to the same business and branch, is active, and has sufficient stock.
4. Lock all affected product rows in a deterministic order to prevent concurrent checkouts overselling stock.
5. Recalculate authoritative prices, discounts, tax, voucher eligibility, voucher remaining uses, and totals on the server. Never trust browser-calculated totals.
6. Validate customer ownership/branch association where a registered customer is selected.
7. Insert the sale header and all sale items.
8. Decrement stock and persist an inventory movement/audit record for every changed product.
9. Increment voucher usage only if redemption is valid and the sale succeeds.
10. Persist payment method, received amount, balance/due, and change due consistently.
11. Commit all changes together or roll all of them back.

## Purchase transaction

A single trusted database transaction must:

1. Accept and enforce an idempotency key.
2. Validate authenticated actor, business, branch, supplier, and product ownership.
3. Lock product rows in a deterministic order.
4. Recalculate line totals and purchase totals on the server.
5. Insert purchase header and all purchase items.
6. Increase stock and write inventory movement records.
7. Persist supplier payment and outstanding balance consistently.
8. Commit all changes together or roll all of them back.

## Permission checks

- Sales: separate grants for viewing, creating, editing, discounting, cancelling, and refunding.
- Purchases: separate grants for viewing, creating, editing, deleting, and recording payments.
- Inventory: separate grants for viewing, adding, editing, deleting, and stock adjustment.
- Vouchers: separate grants for viewing, creating, editing, deactivating, and redeeming.
- Cash register: separate request and approval grants; requester must not approve their own request unless a documented owner policy explicitly allows it.
- All checks must run in trusted SQL/RLS or server-side code. Hiding a button is not a security boundary.

## Failure and retry scenarios

The transaction design must be verified for:

- Two devices attempting to sell the final unit simultaneously.
- Same checkout request submitted twice after a slow response.
- Browser disconnect immediately after database commit but before response.
- Expired/disabled voucher or last available redemption used concurrently.
- Product deleted/deactivated or price changed while cart is open.
- Insufficient stock discovered after checkout begins.
- Staff member removed/deactivated during a session.
- Unauthorized branch, product, customer, supplier, or voucher identifiers.
- Purchase retry after timeout.
- Database error after parent row insertion but before line items or stock movement.

Expected behavior: no partial sale/purchase, no duplicate transaction on retry, no unauthorized cross-branch access, and a clear recoverable status for the client.

## Migration and reconciliation gate

Before enabling cloud writes:

- Verify live schema and current RLS policies from the actual Supabase project.
- Take and verify a recoverable backup.
- Report local-only records by branch and record type without deleting them.
- Provide a dry-run import with duplicate detection and conflict report.
- Require owner confirmation before importing or changing source-of-truth behavior.
- Keep local data readable until reconciliation is accepted.
- Deploy RPCs and RLS policies before switching UI writes.
- Run direct API tests for owner, branch admin, manager, staff, and unassigned identities.
- Verify all required workflows in a staging environment before production activation.

## Current known boundary

The current `Sales.jsx`, `Purchases.jsx`, `Customers.jsx`, and `Vouchers.jsx` workflows use branch-scoped browser storage. Their local saves are not central cloud transactions, and voucher usage is not globally atomic across devices. This remains an explicit limitation until the gates above are satisfied.
