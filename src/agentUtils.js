const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 });

export function buildLocalAgentReply(message, context = {}) {
  const question = String(message || "").toLowerCase();
  const todaySales = Number(context.todaySales || 0);
  const todayProfit = Number(context.todayProfit || 0);
  const todayExpenses = Number(context.todayExpenses || 0);
  const products = Number(context.productCount || 0);
  const customers = Number(context.customerCount || 0);
  const orders = Number(context.orderCount || 0);

  if (/\b(today|aaj|aj|daily|rozana)\b/.test(question) && /(sale|sales|bikri|revenue|order)/.test(question)) {
    return `Aaj ki selected branch summary:\n• Sales: ${money(todaySales)}\n• Orders: ${orders}\n• Estimated profit: ${money(todayProfit)}\n• Expenses: ${money(todayExpenses)}\n\nYeh dashboard ke loaded records par mabni summary hai.`;
  }
  if (/(profit|munafa|faida)/.test(question)) {
    return `Dashboard ke mutabiq selected branch ka aaj ka estimated gross profit ${money(todayProfit)} hai. Aaj ke expenses ${money(todayExpenses)} hain, is liye estimated net profit ${money(todayProfit - todayExpenses)} banta hai. Final accounting ke liye Reports module ka data bhi verify karein.`;
  }
  if (/(stock|inventory|product|maal)/.test(question)) {
    return `Selected branch mein dashboard ke mutabiq ${products} products count huay. Detailed quantity, low-stock aur product updates ke liye Inventory module kholein. Main aapki taraf se stock change nahi karta.`;
  }
  if (/(customer|client|grahak)/.test(question)) {
    return `Selected branch ke dashboard mein ${customers} customers count huay. Customer records aur dues dekhne ke liye Customers module kholein. Main customer data modify nahi karta.`;
  }
  if (/(help|madad|kaise|how|software|app|feature)/.test(question)) {
    return "Main Hamdan Shah hoon, Al Syed Business Suite ka AI assistant. Aap POS sale, inventory, purchases, expenses, customers, invoices, returns, cash register, reports, branches ya backup ke bare mein pooch sakte hain. Filhal basic help mode active hai; advanced paid AI sirf owner ki explicit enablement ke baad available hogi.";
  }
  return "Main Hamdan Shah hoon. Main aapki baat samajhne ki koshish kar raha hoon. Aap sales, profit, stock, customers ya software ke kisi module ke bare mein sawal poochain. Owner ki explicit paid-AI enablement ke baad open-ended jawab bhi available ho sakte hain.";
}

export function sanitizeAgentContext(context = {}) {
  const numeric = ["todaySales", "todayProfit", "todayExpenses", "productCount", "customerCount", "orderCount"];
  const safe = {};
  for (const key of numeric) {
    const value = Number(context[key]);
    safe[key] = Number.isFinite(value) && value >= 0 ? Math.min(value, 1e12) : 0;
  }
  safe.currency = "PKR";
  safe.branchName = String(context.branchName || "").slice(0, 80);
  return safe;
}
