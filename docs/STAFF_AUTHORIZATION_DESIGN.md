# Staff authorization design

## Status

Design only. This document does not change the live Supabase database, deploy an Edge Function, or enable staff invitations. Do not treat the existing browser PIN feature as secure authentication.

## Identity and membership contract

The application login currently accepts a user only when exactly one `business_members` row and exactly one `business_group_members` row are found for the Auth user. A row in `branch_memberships` alone is not sufficient to complete login.

The current `invite-branch-staff` Edge Function creates an Auth invitation and a `branch_memberships` row, but does not create or verify the two membership rows required by login. Therefore the invitation flow is not compatible with the current login contract. Do not expose or deploy this invitation flow until this mismatch is resolved against the actual schema and business ownership model.

## Module permission keys

The future permission document should use explicit module/action grants, rather than a single global set of `view/create/edit/delete` flags.

| Module key | Protected operations |
| --- | --- |
| dashboard | view |
| sales | view, create, edit, refund, cancel, discount |
| inventory | view, create, edit, delete, adjust_stock |
| purchases | view, create, edit, delete |
| customers | view, create, edit, delete, view_financials |
| suppliers | view, create, edit, delete, record_payment |
| expenses | view, create, edit, delete |
| cash_register | view, request_cash_out, request_cash_in, approve, reject |
| invoices | view, create, share |
| reports | view, export |
| vouchers | view, create, edit, deactivate, redeem |
| stock_transfers | view, request, approve, dispatch, receive |
| staff | view, invite, edit_permissions, deactivate |
| branches | view, create, edit |
| settings | view, edit |

Suggested JSON shape for a future branch membership is:

```json
{
  "sales": {
    "view": true,
    "create": true,
    "edit": false,
    "refund": false,
    "cancel": false,
    "discount": false
  },
  "inventory": {
    "view": true,
    "create": true,
    "edit": false,
    "delete": false,
    "adjust_stock": false
  }
}
```

Missing keys must deny access. A UI-only menu restriction is not authorization. Every write and sensitive read must be checked by Supabase RLS or a trusted server-side operation. Business owners/admins may retain an explicit documented bypass; branch staff must have an active assignment and the exact module/action grant.

## Data and policy coverage required before activation

1. Confirm the live definitions and RLS policies for `businesses`, `business_members`, `business_group_members`, `branches`, and `branch_memberships`.
2. Define a single supported provisioning transaction that creates/links Auth identity, business membership, group membership, and branch assignment consistently. Handle existing email identities and duplicate invitations safely.
3. Extend branch authorization to child tables and ledgers, including `sale_items`, `purchase_items`, and `supplier_payments`, with parent-branch checks. Do not assume parent table policies automatically secure child rows.
4. Add server-side checks for sensitive workflows such as refunds, discounts, cash approvals, stock transfers, voucher redemption, and staff permission changes.
5. Add audit records for actor, business, branch, module, action, target, timestamp, and approval details. Do not trust actor IDs supplied by the browser.
6. Test with separate owner, branch admin, manager, staff, and unassigned accounts. Verify denied reads and writes directly through the API, not only through hidden UI controls.

## Current implementation gaps

- `src/UserManagement.jsx` still creates local browser PIN accounts in `localStorage`. These are not Supabase Auth users and do not provide server-side identity or permissions.
- The cloud assignment panel accepts an existing Auth UUID and writes generic action flags. It does not invite a user.
- `src/App.jsx` filters staff navigation using a fixed list. This is presentation only.
- `src/supabase.js` login requires both business and group membership rows.
- The Edge Function currently creates only Auth invitation plus branch assignment; it does not establish the required business/group membership contract.
- Existing branch RLS migration covers selected parent operational tables. Child-table branch isolation and transactional POS/purchase writes remain separate work.
- SQL migrations in this repository are not applied automatically by GitHub Pages.

## Activation rule

Do not enable production staff invitations or remove the security warning until the identity contract, module-level database policies, child-table isolation, deployed function configuration, and direct API authorization tests are all complete.
