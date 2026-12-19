# Exchange Transaction Design

## Status

This document defines the accounting and inventory rules required before enabling a complete exchange screen. The current application has return processing and a tested exchange price/stock calculation foundation, but does not yet have a complete exchange transaction. Do not describe the existing workflow as fully implemented.

## Required transaction model

An exchange is one linked business event containing:
- Original invoice and customer/branch references.
- Returned invoice lines, quantities, original discounted return values, original costs, and resalable/restock decisions.
- Replacement product lines with stable product IDs, quantity, price snapshot, cost snapshot, and line totals.
- Return value, replacement value, difference, extra collection, and customer credit.
- Payment method and payment entry when the customer pays extra.
- Customer-credit liability entry when replacement value is lower; credit must not silently disappear or be represented as invoice cash received.
- Actor, timestamp, unique exchange ID, and idempotency key.

## Accounting rules

1. Returned value is calculated from the original discounted invoice line total, proportionally by returned quantity.
2. Replacement value is calculated from the selected product's current selling price at exchange confirmation; persist a price snapshot.
3. If replacement value exceeds return value, collect only the positive difference.
4. If replacement value is lower, record the difference as customer credit owed, not as cash refund or invoice receipt. A future credit redemption must reduce that liability exactly once.
5. If values are equal, no extra collection or credit is created.
6. Return and replacement costs/profit must be separately traceable. Reports must count the returned sale value/profit reversal and replacement sale value/cost/profit without double counting.
7. Do not mutate the original invoice's received/payment history to pretend that an exchange difference was a normal invoice payment.

## Inventory rules

- Resolve products by stable product ID. Legacy code fallback is allowed only when exactly one product matches.
- Returned resalable goods increase stock; damaged/non-resalable goods do not.
- Replacement quantities decrease stock.
- Combine all movements by inventory row before validating final stock, so exchanging a product for itself is calculated correctly.
- Reject missing/ambiguous product identity, invalid quantities, and negative final stock.
- Stock changes, original invoice return quantities, exchange record, customer-credit entry, and any extra receipt must commit as one database transaction in the cloud implementation.

## Local-storage interim rules

The current browser storage implementation cannot provide multi-key atomic transactions or cross-device consistency. Any interim local workflow must:
- Snapshot the affected sales, products, returns, exchange records, customer credits, and payment records.
- Validate all current values again immediately before writing.
- Write a uniquely identified exchange record to support recovery/reconciliation.
- Attempt rollback on any failed write and clearly report if rollback itself fails.
- Never claim cloud sync or true atomicity.
- Prefer keeping the complete exchange action disabled until the full persistence path is implemented and tested rather than saving only part of an exchange.

## Acceptance tests

- More expensive replacement: collect only the difference.
- Cheaper replacement: create customer credit for the difference, with no cash receipt.
- Equal-value exchange: no receipt or credit.
- Returned damaged item: no stock increase.
- Returned resalable item: stock increases.
- Replacement: stock decreases and insufficient stock rejects the exchange.
- Same-product exchange: net stock delta is correct.
- Duplicate legacy code: reject rather than update an arbitrary item.
- Repeated submit/idempotency: no duplicate stock movement, receipt, credit, or exchange record.
- Any persistence failure: no partial transaction; cloud implementation must roll back at the database transaction boundary.
- Reports: returned revenue/profit reversal and replacement revenue/profit appear in the correct period and do not double count.
