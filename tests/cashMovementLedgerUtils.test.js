import test from "node:test";
import assert from "node:assert/strict";
import { buildCashMovementLedger, summarizeCashMovementLedger } from "../src/cashMovementLedgerUtils.js";

test("ledger records actual initial and later customer receipts excluding change", () => {
  const rows = buildCashMovementLedger({
    sales: [{ id: "I1", customer: "Ali", received: 900, change: 100, paymentMethod: "Cash", createdAt: "2026-12-18", paymentHistory: [{ id: "p1", amount: 200, method: "JazzCash", date: "2026-12-19" }] }],
    isInRange: () => true
  });
  assert.deepEqual(rows.map(row => [row.type, row.amount, row.paymentMethod]), [
    ["Sale receipt", 600, "Cash"], ["Customer collection", 200, "JazzCash"]
  ]);
});

test("ledger includes purchase and supplier payments as outgoing movements", () => {
  const rows = buildCashMovementLedger({
    purchases: [{ id: "P1", supplier: "Vendor", total: 1000, paid: 400, date: "2026-12-18" }],
    supplierPayments: [{ id: "SP1", supplier: "Vendor", amount: 100, date: "2026-12-19", method: "Bank" }],
    isInRange: () => true
  });
  assert.deepEqual(rows.map(row => [row.type, row.direction, row.amount]), [
    ["Purchase payment", "out", 400], ["Supplier payment", "out", 100]
  ]);
});

test("pending manual refunds are excluded; completed payouts are included", () => {
  const rows = buildCashMovementLedger({ returns: [
    { id: "R1", saleId: "I1", refundAmount: 300, refundMethod: "Cash", refundStatus: "pending_manual_refund" },
    { id: "R2", saleId: "I2", refundAmount: 150, refundMethod: "JazzCash", refundStatus: "paid", refundedAt: "2026-12-19" }
  ], isInRange: () => true });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, 150);
  assert.equal(rows[0].direction, "out");
});

test("approved manual cash requests are included; pending/rejected are excluded", () => {
  const rows = buildCashMovementLedger({ manualTransactions: [
    { id: "C1", transaction_type: "cash_in", amount: 500, status: "approved", created_at: "2026-12-18" },
    { id: "C2", transaction_type: "cash_out", amount: 200, status: "pending", created_at: "2026-12-18" },
    { id: "C3", transaction_type: "cash_out", amount: 100, status: "rejected", created_at: "2026-12-18" }
  ], isInRange: () => true });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].direction, "in");
});

test("summary reports cash in, cash out and net without guessing unspecified methods", () => {
  const summary = summarizeCashMovementLedger([
    { direction: "in", amount: 100 }, { direction: "out", amount: 35 }
  ]);
  assert.deepEqual(summary, { cashIn: 100, cashOut: 35, net: 65 });
});

test("completed refunds remain outgoing movements and do not rewrite original sale receipt", () => {
  const rows = buildCashMovementLedger({
    sales: [{ id: "I3", customer: "Noor", received: 700, change: 0, paymentMethod: "Cash", createdAt: "2026-12-10" }],
    returns: [{ id: "R3", saleId: "I3", refundAmount: 300, refundMethod: "Cash", refundStatus: "paid", refundedAt: "2026-12-18" }],
    isInRange: () => true
  });
  assert.equal(rows.find(row => row.type === "Sale receipt").amount, 1000);
  assert.equal(rows.find(row => row.type === "Customer refund").amount, 300);
  assert.equal(summarizeCashMovementLedger(rows).net, 700);
});


test("pending refund restores the original invoice receipt but is not an outgoing movement", () => {
  const rows = buildCashMovementLedger({
    sales: [{ id: "I4", customer: "Sara", received: 700, paymentMethod: "Cash", createdAt: "2026-12-10" }],
    returns: [{ id: "R4", saleId: "I4", refundAmount: 300, refundMethod: "Cash", refundStatus: "pending_manual_refund", date: "2026-12-18" }],
    isInRange: () => true
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, "Sale receipt");
  assert.equal(rows[0].amount, 1000);
  assert.equal(summarizeCashMovementLedger(rows).net, 1000);
});


test("ledger includes operating expenses as outgoing movements", () => {
  const rows = buildCashMovementLedger({
    expenses: [
      { id: "E1", category: "Rent", description: "Shop rent", amount: 12000, date: "2026-12-18", paymentMethod: "Cash" },
      { id: "E2", category: "Internet", amount: 2500, date: "2026-12-18" }
    ],
    isInRange: () => true
  });
  assert.deepEqual(rows.map(row => [row.type, row.direction, row.amount, row.paymentMethod]), [
    ["Operating expense", "out", 12000, "Cash"],
    ["Operating expense", "out", 2500, "Unspecified"]
  ]);
  assert.deepEqual(summarizeCashMovementLedger(rows), { cashIn: 0, cashOut: 14500, net: -14500 });
});


test("ledger displays business dates instead of later record creation timestamps", () => {
  const rows = buildCashMovementLedger({
    sales: [{ id: "I5", received: 100, paymentMethod: "Cash", date: "2026-12-01", createdAt: "2026-12-19T12:00:00Z" }],
    purchases: [{ id: "P5", paid: 50, date: "2026-12-02", createdAt: "2026-12-19T12:00:00Z" }],
    expenses: [{ id: "E5", amount: 20, date: "2026-12-03", createdAt: "2026-12-19T12:00:00Z" }],
    supplierPayments: [{ id: "SP5", amount: 10, date: "2026-12-04", createdAt: "2026-12-19T12:00:00Z" }],
    isInRange: () => true
  });
  assert.deepEqual(rows.map(row => row.date), [
    "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"
  ]);
});


test("cash ledger filters paid refunds by payout date, not original return date", () => {
  const returns = [{
    id: "R6", saleId: "I6", refundAmount: 225, refundMethod: "Bank",
    refundStatus: "paid", date: "2026-12-10", refundedAt: "2026-12-18"
  }];
  const onReturnDate = record => String(record.date || "").startsWith("2026-12-10");
  const onPayoutDate = record => String(record.date || "").startsWith("2026-12-18");
  assert.equal(buildCashMovementLedger({ returns, isInRange: onReturnDate }).length, 0);
  const payoutRows = buildCashMovementLedger({ returns, isInRange: onPayoutDate });
  assert.equal(payoutRows.length, 1);
  assert.equal(payoutRows[0].date, "2026-12-18");
  assert.equal(payoutRows[0].amount, 225);
});
