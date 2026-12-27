import test from "node:test";
import assert from "node:assert/strict";
import { buildWhatsAppInvoiceMessage } from "../src/whatsappUtils.js";

const money = (value, currency = "PKR") => `Rs. ${Number(value || 0).toFixed(2)}`;
const formatDate = value => String(value || "");

test("invoice WhatsApp message includes item lines and payment breakdown", () => {
  const message = buildWhatsAppInvoiceMessage({
    sale: {
      id: "INV-1", customer: "Ali", date: "18/12/2026",
      items: [{ name: "Ring", quantity: 2, total: 1800 }],
      subtotal: 2000, discount: 200, voucherCode: "SAVE10",
      total: 1800, paymentMethod: "Cash", received: 2000,
      remaining: 0, change: 200
    },
    business: { businessName: "Al Syed Jewellers", currency: "PKR" },
    invoiceNumber: value => value.id,
    formatDate,
    money
  });
  assert.match(message, /Ring x 2 = Rs\. 1800\.00/);
  assert.match(message, /Discount: Rs\. 200\.00/);
  assert.match(message, /Voucher: SAVE10/);
  assert.match(message, /TOTAL: Rs\. 1800\.00/);
  assert.match(message, /Change returned: Rs\. 200\.00/);
});

test("message handles legacy invoices without item arrays", () => {
  const message = buildWhatsAppInvoiceMessage({
    sale: { id: "OLD-1", total: 500, received: 500 },
    business: { currency: "PKR" },
    invoiceNumber: value => value.id,
    formatDate,
    money
  });
  assert.match(message, /No item details recorded/);
  assert.match(message, /TOTAL: Rs\. 500\.00/);
});

test("WhatsApp invoice includes tax and each split tender allocation", () => {
  const message = buildWhatsAppInvoiceMessage({
    sale: {
      id: "INV-TAX-1",
      subtotal: 1000,
      discount: 100,
      taxAmount: 162,
      taxRate: 18,
      taxLabel: "GST",
      taxMode: "exclusive",
      total: 1062,
      received: 1062,
      remaining: 0,
      paymentMethod: "other",
      paymentHistory: [
        { id: "p1", method: "cash", amount: 500 },
        { id: "p2", method: "jazzcash", amount: 562 }
      ]
    },
    business: { businessName: "Al Syed Group", currency: "PKR" },
    invoiceNumber: value => value.id,
    formatDate,
    money
  });
  assert.match(message, /GST \(18% exclusive\): Rs\. 162\.00/);
  assert.match(message, /Payment Methods:/);
  assert.match(message, /cash: Rs\. 500\.00/);
  assert.match(message, /jazzcash: Rs\. 562\.00/);
});
