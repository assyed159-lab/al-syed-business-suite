const EXPORT_FORMAT = "al-syed-offline-pos-recovery";
const EXPORT_VERSION = 1;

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
    if (!sale?.id || sale.businessId !== businessId ||
        sale.branchId !== branchId || sale.userId !== userId ||
        sale.status === "synced" || !sale.sale || !Array.isArray(sale.sale.items)) {
      throw new Error("Recovery list mein invalid ya out-of-scope sale mili; export rok diya gaya.");
    }

    const items = sale.sale.items.map(item => {
      const productId = String(item?.productId || "");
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

    return {
      id: String(sale.id),
      schemaVersion: Number(sale.schemaVersion || 1),
      createdAt: String(sale.createdAt || ""),
      status: String(sale.status || "unknown"),
      attempts: Number(sale.attempts || 0),
      sale: {
        customerId: sale.sale.customerId || null,
        customerName: sale.sale.customerName || null,
        customerPhone: sale.sale.customerPhone || null,
        items,
        ...amounts,
        paymentMethod: String(sale.sale.paymentMethod || "cash")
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
