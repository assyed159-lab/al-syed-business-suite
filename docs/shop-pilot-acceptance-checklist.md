# Shop pilot acceptance checklist

Run this checklist with a dedicated test shop or clearly marked test records before entering real customer transactions. Do not use another shop's production data as test data.

## Access and shop setup
- [ ] Owner can sign in with the correct email and password.
- [ ] The signed-in account sees only its own business and assigned branches.
- [ ] Shop name, phone, address, invoice footer and PKR currency are correct.
- [ ] Main Branch is active and the owner can switch only to authorized branches.
- [ ] Staff can see only the modules and branches explicitly assigned to them.

## Inventory and purchasing
- [ ] Create a test category and product with a unique barcode/code.
- [ ] Search the product by name and scan/type its barcode.
- [ ] Record an opening quantity and verify the displayed stock.
- [ ] Create a purchase with supplier, quantity and purchase price.
- [ ] Confirm stock increases once and the supplier balance/payment history is correct.
- [ ] Change stock through the approved adjustment flow and verify the stock movement audit.
- [ ] Verify archived products are no longer offered for new sales but remain in historical records.

## POS and customer payments
- [ ] Create a test customer and complete a cash sale.
- [ ] Enter a tender greater than the bill and verify change calculation (example: Rs. 1,500 bill, Rs. 2,000 received, Rs. 500 change).
- [ ] Test partial payment and customer outstanding balance.
- [ ] Test each enabled payment method separately; do not treat a recorded digital payment as provider-confirmed settlement.
- [ ] Confirm invoice number, item quantities, discounts, totals and printed/shared invoice details.
- [ ] Retry the same submitted transaction after a simulated network interruption and confirm no duplicate sale/payment is created.

## Returns, expenses and cash register
- [ ] Return a test item and verify stock and refund/credit behavior.
- [ ] Exchange an item and verify both outgoing and incoming stock movements.
- [ ] Record an expense and confirm the report and cash ledger reflect the correct movement.
- [ ] Request cash-in and cash-out; verify pending requests do not change approved cash totals.
- [ ] Approve/reject requests as an authorized admin and verify the ledger.
- [ ] Close the day and verify the closing report and staff permission behavior.

## Reports, branches and data protection
- [ ] Compare sales, receipts, dues, expenses, profit, purchases and returns against the test transactions.
- [ ] Verify branch-level reports do not leak another branch's restricted data.
- [ ] Transfer stock between two authorized branches and verify both sides and audit history.
- [ ] Download a local backup and a cloud backup; store them outside the device.
- [ ] Review a legacy archive only as a preview; do not import unassigned legacy data into a live shop.
- [ ] Verify that account sessions, tokens and device-local preferences are not exported.

## Pilot release gate
- [ ] All critical tests above pass on the release commit.
- [ ] GitHub Build, PostgreSQL integration, migration syntax, RLS, Edge Function type checks and backup workflows are green for the exact release commit.
- [ ] Required database migrations are applied in order only after owner approval and verified against the live migration history.
- [ ] Required Edge Functions are deployed and smoke-tested with the least-privileged secrets.
- [ ] Super Admin account, redirect URLs, SMTP/invitation email and independent payment verification are configured before activating SaaS registration/subscription features.
- [ ] Automatic WhatsApp reports remain disabled until the approved template, sender credentials, scheduler and one-recipient test are complete.
- [ ] Owner approves the production deployment window and the rollback/backup plan is ready.

**Important:** Passing automated tests does not replace this real-shop acceptance test. Do not start real sales until the release commit has been deployed and the owner has confirmed the live login, shop data, payment and backup checks.
