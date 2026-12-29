const EXPORT_FORMAT = "al-syed-offline-pos-recovery";
const EXPORT_VERSION = 1;
const PAYMENT_METHODS = new Set(["cash", "card", "jazzcash", "easypaisa", "bank", "other"]);

export function createOfflineRecoveryExport({
  businessId,
  branchId,
  userId,
  sales,
  exportedAt = new Date().toISOString()
}) {
  if (!businessId || !branchId || !userId) {
    throw new Error("Recovery export ke liye business, branch aur user scope zaroori hai.");
  }
  if (!Array.isArray(sales) || sales.length === 0) {
    throw new Error("Is branch mein export karne ke liye koi pending offline sale nahi.");
  }
  if (!Number.isFinite(Date.parse(exportedAt))) {
    throw new Error("Recovery export ka time durust nahi.");
  }

  const safeSales = sales.map((sale) => {
    if (!sale?.id || !String(sale.id).trim() ||
        sale.businessId !== businessId ||
        sale.branchId !== branchId ||
        sale.userId !== userId ||
        sale.status === "synced" ||
        !sale.sale ||
        !Array.isArray(sale.sale.items) ||
        sale.sale.items.length === 0) {
      throw new Error("Recovery list mein invalid ya out-of-scope sale mili; export rok diya gaya.");
    }

    const createdAt = String(sale.createdAt || "");
    const schemaVersion = Number(sale.schemaVersion || 1);
    const attempts = Number(sale.attempts || 0);
    if (!Number.isFinite(Date.parse(createdAt)) ||
        !Number.isInteger(schemaVersion) || schemaVersion < 1 ||
        !Number.isInteger(attempts) || attempts < 0) {
      throw new Error("Recovery export mein sale metadata durust nahi.");
    }

    const items = sale.sale.items.map(item => {
      const productId = String(item?.productId || "").trim();
      const quantity = Number(item?.quantity);
      const unitPrice = Number(item?.unitPrice);
      if (!productId || !Number.isFinite(quantity) || quantity <= 0 ||
          !Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error("Recovery export mein product quantity ya price durust nahi.");
      }
      return { productId, quantity, unitPrice };
    });
    const amounts = {
      subtotal: Number(sale.sale.subtotal),
      discount: Number(sale.sale.discount || 0),
      total: Number(sale.sale.total),
      received: Number(sale.sale.received)
    };
    if (!Object.values(amounts).every(Number.isFinite) ||
        amounts.subtotal < 0 || amounts.discount < 0 ||
        amounts.discount > amounts.subtotal || amounts.total < 0 ||
        amounts.received < 0 ||
        Math.round(amounts.total * 100) > Math.round((amounts.subtotal - amounts.discount) * 100)) {
      throw new Error("Recovery export mein sale amounts durust nahi.");
    }
    const calculatedSubtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    if (Math.round(calculatedSubtotal * 100) !== Math.round(amounts.subtotal * 100)) {
      throw new Error("Recovery export mein subtotal product quantities aur prices se match nahi karta.");
    }

    const paymentMethodInput = String(sale.sale.paymentMethod || "cash").trim().toLowerCase();
    const paymentMethod = paymentMethodInput === "bank transfer" ? "bank" : paymentMethodInput;
    if (!PAYMENT_METHODS.has(paymentMethod)) {
      throw new Error("Recovery export mein payment method supported nahi.");
    }

    return {
      id: String(sale.id),
      schemaVersion,
      createdAt,
      status: String(sale.status || "unknown"),
      attempts,
      sale: {
        customerId: sale.sale.customerId || null,
        customerName: sale.sale.customerName || null,
        customerPhone: sale.sale.customerPhone || null,
        items,
        ...amounts,
        paymentMethod
      }
    };
  });

  return JSON.stringify({
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt,
    businessId: String(businessId),
    branchId: String(branchId),
    sales: safeSales
  }, null, 2);
}
