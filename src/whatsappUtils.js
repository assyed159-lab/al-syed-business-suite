export function normalizeWhatsAppNumber(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = "92" + digits.slice(1);
  else if (digits.length === 10 && digits.startsWith("3")) digits = "92" + digits;
  if (digits.length < 10 || digits.length > 15) return "";
  return digits;
}

export function buildWhatsAppInvoiceMessage({ sale, business, invoiceNumber, formatDate, money }) {
  const currency = business.currency || "PKR";
  const inclusiveTax = Number(sale.taxAmount || 0) > 0 &&
    String(sale.taxMode || "exclusive").toLowerCase() === "inclusive";
  const explicitTaxableBase = Number(sale.taxableBase);
  const taxableBase = Number.isFinite(explicitTaxableBase)
    ? Math.max(0, explicitTaxableBase)
    : Math.max(0, Number(sale.total || 0) - Number(sale.taxAmount || 0));
  const itemLines = Array.isArray(sale.items) && sale.items.length
    ? sale.items.map(item =>
        `- ${item.name || "Item"} x ${Number(item.quantity || 0)} = ${money(item.total ?? (Number(item.price || 0) * Number(item.quantity || 0)), currency)}`
      )
    : ["No item details recorded"];

  return [
    "AL SYED BUSINESS SUITE",
    business.businessName || "",
    business.phone ? `Phone: ${business.phone}` : "",
    business.address || "",
    "SALES INVOICE",
    `Invoice: ${invoiceNumber(sale)}`,
    `Customer: ${sale.customer || "Walk-in Customer"}`,
    `Date: ${formatDate(sale.date || sale.createdAt, business.dateFormat)}`,
    "",
    "ITEMS",
    ...itemLines,
    "",
    sale.subtotal !== undefined ? `Subtotal${inclusiveTax ? " (tax-inclusive)" : ""}: ${money(sale.subtotal, currency)}` : "",
    Number(sale.discount || 0) > 0 ? `Discount: ${money(sale.discount, currency)}` : "",
    inclusiveTax ? `Taxable Amount (after discount): ${money(taxableBase, currency)}` : "",
    Number(sale.taxAmount || 0) > 0 ? `${sale.taxLabel || "Tax"} (${Number(sale.taxRate || 0)}% ${sale.taxMode || "exclusive"}${inclusiveTax ? ", included in total" : ""}): ${money(sale.taxAmount, currency)}` : "",
    sale.voucherCode ? `Voucher: ${sale.voucherCode}` : "",
    `TOTAL: ${money(sale.total, currency)}`,
    Array.isArray(sale.paymentHistory) && sale.paymentHistory.length > 1 ? "Payment Methods:" : `Payment Method: ${sale.paymentMethod || "Not recorded"}`,
    ...(Array.isArray(sale.paymentHistory) && sale.paymentHistory.length > 1
      ? sale.paymentHistory.map(payment => `- ${String(payment.method || "other").replace(/_/g, " ")}: ${money(payment.amount, currency)}`)
      : []),
    `Received: ${money(sale.received, currency)}`,
    `Remaining: ${money(sale.remaining, currency)}`,
    Number(sale.change || 0) > 0 ? `Change returned: ${money(sale.change, currency)}` : "",
    business.invoiceFooter || "Thank you for your business!",
    business.receiptMessage || ""
  ].filter(Boolean).join("\n");
}
