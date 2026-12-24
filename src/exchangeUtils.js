import { resolveInventoryProductIndex } from "./stockIdentityUtils.js";
import { parsePosQuantity } from "./posQuantityUtils.js";

const round = value => Number(Number(value || 0).toFixed(2));

export function calculateExchangeSettlement(returnValue, replacementValue) {
  const returned = Number(Number(returnValue || 0).toFixed(2));
  const replacement = Number(Number(replacementValue || 0).toFixed(2));
  if (!Number.isFinite(returned) || !Number.isFinite(replacement) || returned <= 0 || replacement <= 0) {
    return { ok: false, error: "Exchange return aur replacement dono ki value zero se zyada honi chahiye." };
  }
  const difference = round(replacement - returned);
  return {
    ok: true,
    returnValue: returned,
    replacementValue: replacement,
    difference,
    customerPays: Math.max(0, difference),
    customerCredit: Math.max(0, -difference)
  };
}

export function getReplacementLine(product, quantity) {
  const qty = parsePosQuantity(quantity);
  const price = Number(product?.salePrice ?? product?.price ?? product?.sellingPrice ?? 0);
  const costEach = Number(product?.purchasePrice ?? product?.costPrice ?? 0);
  if (qty === null || !Number.isFinite(price) || price <= 0 || !Number.isFinite(costEach) || costEach < 0) {
    return { ok: false, error: "Replacement product, quantity ya price valid nahi." };
  }
  return {
    ok: true,
    item: {
      productId: product.id || null,
      name: product.name || "Product",
      code: product.code || "",
      barcode: product.barcode || "",
      sku: product.sku || "",
      quantity: qty,
      price: round(price),
      purchasePrice: round(costEach),
      total: round(price * qty),
      cost: round(costEach * qty),
      profit: round((price - costEach) * qty)
    }
  };
}

export function calculateExchangeStock(products, returnedItems, replacementItems) {
  const list = Array.isArray(products) ? products : [];
  const deltas = new Map();
  const resolve = item => {
    const result = resolveInventoryProductIndex(list, item);
    if (!result.ok) throw new Error(result.error);
    return result.index;
  };
  try {
    for (const item of returnedItems || []) {
      const qty = parsePosQuantity(item?.quantity);
      if (qty === null) throw new Error("invalid_quantity");
      if (item.restock !== false) {
        const index = resolve(item);
        deltas.set(index, (deltas.get(index) || 0) + qty);
      }
    }
    for (const item of replacementItems || []) {
      const qty = parsePosQuantity(item?.quantity);
      if (qty === null) throw new Error("invalid_quantity");
      const index = resolve(item);
      deltas.set(index, (deltas.get(index) || 0) - qty);
    }
    const updatedProducts = list.map((product, index) => {
      const next = Number(product.quantity || 0) + (deltas.get(index) || 0);
      if (!Number.isFinite(next) || next < 0) throw new Error("insufficient_stock");
      return deltas.has(index) ? { ...product, quantity: next } : product;
    });
    return { ok: true, products: updatedProducts, deltas, error: "" };
  } catch (error) {
    return { ok: false, products: list, deltas: new Map(), error: error.message || "invalid_stock" };
  }
}
