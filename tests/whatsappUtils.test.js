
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


test("inclusive-tax WhatsApp invoice shows taxable base and marks tax as included in total", () => {
  const message = buildWhatsAppInvoiceMessage({
    sale: {
      id: "INV-INCLUSIVE-TAX",
      subtotal: 100,
      discount: 10,
      taxableBase: 81.82,
      taxAmount: 8.18,
      taxRate: 10,
      taxLabel: "GST",
      taxMode: "inclusive",
      total: 90,
      received: 90,
      remaining: 0,
      paymentMethod: "cash"
    },
    business: { currency: "PKR" },
    invoiceNumber: value => value.id,
    formatDate,
    money
  });
  assert.match(message, /Subtotal \(tax-inclusive\): Rs\. 100\.00/);
  assert.match(message, /Discount: Rs\. 10\.00/);
  assert.match(message, /Taxable Amount \(after discount\): Rs\. 81\.82/);
  assert.match(message, /GST \(10% inclusive, included in total\): Rs\. 8\.18/);
  assert.match(message, /TOTAL: Rs\. 90\.00/);
});