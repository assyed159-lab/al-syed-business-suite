import { calculateExchangeStock, getReplacementLine } from "./exchangeUtils.js";
import { getReturnLineAmounts, getReturnableQuantity } from "./returnUtils.js";
import { calculateLoyaltyPoints } from "./loyaltyUtils.js";
import { parsePosQuantity } from "./posQuantityUtils.js";

const round = value => Number(Number(value || 0).toFixed(2));

function validateReturnedItems(sale, returnedItems) {
  const totalsByLine = new Map();
  const normalized = [];
  for (const item of returnedItems) {
    const index = Number(item?.lineIndex);
    if (!Number.isInteger(index) || index < 0 || index >= sale.items.length) {
      return { ok: false, error: "invalid_return_line" };
    }
    const line = sale.items[index];
    const quantity = parsePosQuantity(item?.quantity);
    if (quantity === null) {
      return { ok: false, error: "invalid_return_quantity" };
    }
    const totalQuantity = (totalsByLine.get(index) || 0) + quantity;
    if (totalQuantity > getReturnableQuantity(line)) {
      return { ok: false, error: "return_quantity_exceeded" };
    }
    totalsByLine.set(index, totalQuantity);
    if (line.productId && item.productId && String(line.productId) !== String(item.productId)) {
      return { ok: false, error: "return_product_mismatch" };
    }
    const amounts = getReturnLineAmounts(line, quantity);
    const matches = ["amount", "cost", "profit"].every(key =>
      Number.isFinite(Number(item[key])) && Math.abs(round(item[key]) - amounts[key]) <= 0.01
    );
    if (!matches) return { ok: false, error: "invalid_return_amount" };
    normalized.push({
      ...item, lineIndex: index,
      productId: line.productId || item.productId || null,
      name: line.name || item.name || "Product",
      code: line.code || item.code || "",
      quantity, amount: amounts.amount, cost: amounts.cost, profit: amounts.profit
    });
  }
  return { ok: true, items: normalized };
}

/**
 * Calculates an exchange against the original invoice.
 * The returned value first settles the old invoice due; any remaining value
 * offsets the replacement. Only the positive replacement-vs-return difference
 * can be collected at the counter. Excess value becomes customer credit.
 */
export function prepareExchange({ sale, products, returnedItems, replacementItems, paymentReceived = 0, paymentMethod = "Cash" }) {
  if (!sale || !Array.isArray(sale.items) || !Array.isArray(returnedItems) || !returnedItems.length) {
    return { ok: false, error: "invalid_exchange" };
  }
  if (!Array.isArray(replacementItems) || !replacementItems.length) {
    return { ok: false, error: "replacement_required" };
  }
  const validatedReturns = validateReturnedItems(sale, returnedItems);
  if (!validatedReturns.ok) return validatedReturns;
  const safeReturnedItems = validatedReturns.items;
  const returnValue = round(safeReturnedItems.reduce((sum, item) => sum + item.amount, 0));
  const replacementValue = round(replacementItems.reduce((sum, item) => sum + Number(item.total || 0), 0));
  if (returnValue <= 0 || replacementValue <= 0) return { ok: false, error: "invalid_value" };

  const oldDue = Math.max(0, Number(sale.remaining || 0));
  const customerPays = round(Math.max(0, replacementValue - returnValue));
  const paidNow = Number(paymentReceived);
  if (!Number.isFinite(paidNow) || paidNow < 0 || paidNow > customerPays) {
    return { ok: false, error: "invalid_payment" };
  }
  const customerCredit = round(Math.max(0, returnValue - oldDue - replacementValue));
  const newTotal = round(Math.max(0, Number(sale.total || 0) - returnValue + replacementValue));
  const newDue = round(Math.max(0, oldDue - returnValue + replacementValue - paidNow));
  const stock = calculateExchangeStock(products, safeReturnedItems, replacementItems);
  if (!stock.ok) return { ok: false, error: stock.error };

  const returnedByLine = new Map();
  safeReturnedItems.forEach(item => returnedByLine.set(item.lineIndex, (returnedByLine.get(item.lineIndex) || 0) + item.quantity));
  const updatedItems = sale.items.map((line, index) => {
    const quantity = returnedByLine.get(index) || 0;
    return quantity ? { ...line, returnedQuantity: Number(line.returnedQuantity || 0) + quantity } : line;
  });
  const returnCost = round(safeReturnedItems.reduce((sum, item) => sum + item.cost, 0));
  const replacementCost = round(replacementItems.reduce((sum, item) => sum + Number(item.cost || 0), 0));
  const returnProfit = round(safeReturnedItems.reduce((sum, item) => sum + item.profit, 0));
  const replacementProfit = round(replacementItems.reduce((sum, item) => sum + Number(item.profit || 0), 0));
  const now = new Date().toISOString();
  const updatedSale = {
    ...sale, items: updatedItems, total: newTotal,
    loyaltyPointsEarned: calculateLoyaltyPoints(newTotal, sale.customerId),
    cost: round(Math.max(0, Number(sale.cost || 0) - returnCost + replacementCost)),
    profit: round(Number(sale.profit || 0) - returnProfit + replacementProfit),
    received: round(Math.max(0, Number(sale.received ?? sale.payment ?? 0) + paidNow)),
    remaining: newDue,
    returnedTotal: round(Number(sale.returnedTotal || 0) + returnValue),
    returnedProfit: round(Number(sale.returnedProfit || 0) + returnProfit),
    exchangedTotal: round(Number(sale.exchangedTotal || 0) + replacementValue),
    exchangePaymentReceived: round(Number(sale.exchangePaymentReceived || 0) + paidNow),
    paymentHistory: paidNow > 0
      ? [...(Array.isArray(sale.paymentHistory) ? sale.paymentHistory : []), {
          id: "EXCPAY-" + Date.now(), amount: paidNow, method: paymentMethod, date: now, source: "exchange"
        }]
      : sale.paymentHistory || [],
    lastExchangeAt: now
  };
  const exchange = {
    id: "EXC-" + Date.now(), saleId: sale.id,
    customer: sale.customer || "Walk-in Customer", customerId: sale.customerId || null,
    returnedItems: safeReturnedItems, replacementItems,
    returnValue, replacementValue, customerPays,
    paymentReceived: round(paidNow), customerCredit, oldDue, newDue,
    paymentMethod: paidNow > 0 ? paymentMethod : "",
    date: now, createdAt: now
  };
  return { ok: true, products: stock.products, updatedSale, exchange, customerPays, customerCredit, newDue };
}

export function buildReplacementLine(product, quantity) {
  return getReplacementLine(product, quantity);
}
