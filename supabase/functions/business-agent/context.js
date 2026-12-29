const NUMERIC_CONTEXT_KEYS = [
  "todaySales",
  "todayProfit",
  "todayExpenses",
  "productCount",
  "customerCount",
  "orderCount"
];

export function sanitizeBusinessAgentContext(input) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const safe = { currency: "PKR" };
  for (const key of NUMERIC_CONTEXT_KEYS) {
    const value = Number(source[key]);
    safe[key] = Number.isFinite(value) && value >= 0 ? Math.min(value, 1e12) : 0;
  }
  safe.branchName = String(source.branchName || "").slice(0, 80);
  return safe;
}
