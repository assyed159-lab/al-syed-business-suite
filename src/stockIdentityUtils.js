export function resolveInventoryProductIndex(products, item) {
  const list = Array.isArray(products) ? products : [];
  let matches = [];
  if (item?.productId) {
    matches = list
      .map((product, index) => ({ product, index }))
      .filter(entry => String(entry.product?.id || "") === String(item.productId));
  } else {
    const code = String(item?.code || "").trim().toLowerCase();
    matches = code
      ? list.map((product, index) => ({ product, index }))
          .filter(entry => String(entry.product?.code || "").trim().toLowerCase() === code)
      : [];
  }
  if (matches.length !== 1) {
    return {
      ok: false,
      index: -1,
      error: matches.length > 1 ? "duplicate" : "missing"
    };
  }
  return { ok: true, index: matches[0].index, error: "" };
}

export function calculateStockDeductions(products, items) {
  const deductions = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    const match = resolveInventoryProductIndex(products, item);
    if (!match.ok) return { ok: false, deductions: new Map(), error: match.error };
    const quantity = Number(item?.quantity || 0);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { ok: false, deductions: new Map(), error: "invalid_quantity" };
    }
    deductions.set(match.index, (deductions.get(match.index) || 0) + quantity);
  }
  return { ok: true, deductions, error: "" };
}
