import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GRAPH_VERSION = Deno.env.get("WHATSAPP_GRAPH_API_VERSION") || "v27.0";
const TIME_ZONE = "Asia/Karachi";

function zonedParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, part.value]));
}

function amount(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function sum(rows: any[], key: string) {
  return rows.reduce((total, row) => total + amount(row[key]), 0);
}

async function allRows(query: any) {
  const result: any[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const { data, error } = await query.range(offset, offset + 999);
    if (error) throw error;
    const page = Array.isArray(data) ? data : [];
    result.push(...page);
    if (page.length < 1000) return result;
  }
  throw new Error("Daily report exceeds the safe 10,000-row processing limit.");
}

function utcBoundsForPakistanDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day, -5, 0, 0));
  const end = new Date(start.getTime() + 86400000);
  return { start: start.toISOString(), end: end.toISOString() };
}

function formatReport(data: any) {
  const money = (value: number) => Math.round(value * 100) / 100;
  const lines = [
    "Al Syed Business Suite — Daily Report",
    `Shop: ${String(data.businessName || "Business").slice(0, 80)}`,
    `Date: ${data.reportDate}`,
    `Sales: Rs. ${money(data.sales.total).toLocaleString("en-PK")}`,
    `Received: Rs. ${money(data.sales.received).toLocaleString("en-PK")}`,
    `Customer dues: Rs. ${money(data.sales.outstanding).toLocaleString("en-PK")}`,
    `Gross profit: Rs. ${money(data.sales.profit).toLocaleString("en-PK")}`,
    `Expenses: Rs. ${money(data.expenses.total).toLocaleString("en-PK")}`,
    `Net profit: Rs. ${money(data.sales.profit - data.expenses.total).toLocaleString("en-PK")}`,
    `Orders: ${data.sales.orders}`,
    `Purchases: Rs. ${money(data.purchases.total).toLocaleString("en-PK")}`,
    `Supplier paid: Rs. ${money(data.supplierPayments.total).toLocaleString("en-PK")}`,
    `Returns: Rs. ${money(data.returns.total).toLocaleString("en-PK")} (refund Rs. ${money(data.returns.refunded).toLocaleString("en-PK")})`,
    `Stock alerts: ${data.inventory.outOfStock} out, ${data.inventory.lowStock} low`,
    `Cash ledger: ${data.cash.available ? `In Rs. ${money(data.cash.in).toLocaleString("en-PK")} / Out Rs. ${money(data.cash.out).toLocaleString("en-PK")}` : "temporarily unavailable"}`,
    "Open Al Syed Business Suite for full details."
  ];
  return lines.join("\n").slice(0, 1024);
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const templateName = Deno.env.get("WHATSAPP_DAILY_REPORT_TEMPLATE");
  const templateLanguage = Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") || "en_US";
  const apiKey = request.headers.get("apikey") || "";
  const authorization = request.headers.get("Authorization") || "";
  if (!serviceKey || apiKey !== serviceKey || authorization !== `Bearer ${serviceKey}`) {
    return new Response("Unauthorized scheduler request", { status: 401 });
  }
  if (!supabaseUrl || !phoneNumberId || !accessToken || !templateName) {
    return Response.json({ error: "WhatsApp sender secrets are not configured." }, { status: 503 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const now = new Date();
  const nowParts = zonedParts(now);
  const reportDate = `${nowParts.year}-${nowParts.month}-${nowParts.day}`;
  const { data: settings, error: settingsError } = await admin
    .from("whatsapp_daily_report_settings")
    .select("business_id,recipient_phone,enabled,send_time,timezone")
    .eq("enabled", true)
    .eq("timezone", TIME_ZONE)
    .lte("send_time", `${nowParts.hour}:${nowParts.minute}:00`);
  if (settingsError) return Response.json({ error: "Report settings could not be loaded." }, { status: 502 });

  const outcomes: any[] = [];
  for (const setting of settings || []) {
    const { data: claimId, error: claimError } = await admin.rpc("claim_whatsapp_daily_report", {
      p_business_id: setting.business_id,
      p_report_date: reportDate
    });
    if (claimError || !claimId) continue;

    try {
      const { start, end } = utcBoundsForPakistanDate(reportDate);
      const businessId = setting.business_id;
      const [
        businessResult, salesRows, expenseRows, purchaseRows, supplierRows,
        returnRows, productRows, ledgerRows
      ] = await Promise.all([
        admin.from("businesses").select("name").eq("id", businessId).maybeSingle(),
        allRows(admin.from("sales").select("id,total,received,remaining,profit,sale_date").eq("business_id", businessId).gte("sale_date", start).lt("sale_date", end)),
        allRows(admin.from("expenses").select("amount,expense_date").eq("business_id", businessId).eq("expense_date", reportDate)),
        allRows(admin.from("purchases").select("total,purchase_date").eq("business_id", businessId).eq("purchase_date", reportDate)),
        allRows(admin.from("supplier_payment_events").select("amount,payment_date").eq("business_id", businessId).eq("payment_date", reportDate)),
        allRows(admin.from("sales_returns").select("amount,refund_amount,created_at").eq("business_id", businessId).gte("created_at", start).lt("created_at", end)),
        allRows(admin.from("products").select("name,quantity,minimum_stock").eq("business_id", businessId).eq("is_active", true)),
        allRows(admin.from("cash_ledger_entries").select("direction,amount,entry_type,occurred_at").eq("business_id", businessId).gte("occurred_at", start).lt("occurred_at", end)).catch(() => null)
      ]);
      if (businessResult.error) throw businessResult.error;

      const outOfStock = productRows.filter(row => amount(row.quantity) <= 0).length;
      const lowStock = productRows.filter(row => amount(row.quantity) > 0 && amount(row.quantity) <= amount(row.minimum_stock)).length;
      const cashAvailable = Array.isArray(ledgerRows);
      const cashRows = cashAvailable ? ledgerRows : [];
      const cashIn = cashRows.filter(row => row.direction === "in").reduce((n, row) => n + amount(row.amount), 0);
      const cashOut = cashRows.filter(row => row.direction === "out").reduce((n, row) => n + amount(row.amount), 0);
      const cashReceipts = cashRows.filter(row => row.direction === "in" && ["sale_receipt", "customer_collection"].includes(row.entry_type)).reduce((n, row) => n + amount(row.amount), 0);
      const report = {
        businessName: businessResult.data?.name || "Business",
        reportDate,
        sales: {
          total: sum(salesRows, "total"),
          received: cashAvailable ? cashReceipts : sum(salesRows, "received"),
          outstanding: sum(salesRows, "remaining"),
          profit: sum(salesRows, "profit"),
          orders: salesRows.length
        },
        expenses: { total: sum(expenseRows, "amount") },
        purchases: { total: sum(purchaseRows, "total") },
        supplierPayments: { total: sum(supplierRows, "amount") },
        returns: {
          total: sum(returnRows, "amount"),
          refunded: sum(returnRows, "refund_amount")
        },
        inventory: { outOfStock, lowStock },
        cash: { available: cashAvailable, in: cashIn, out: cashOut }
      };
      const text = formatReport(report);
      const recipient = String(setting.recipient_phone || "").replace(/\D/g, "");
      if (!/^\d{8,15}$/.test(recipient)) throw new Error("Recipient phone number is invalid.");
      const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: recipient,
          type: "template",
          template: {
            name: templateName,
            language: { code: templateLanguage },
            components: [{ type: "body", parameters: [{ type: "text", text }] }]
          }
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload?.error?.message || "WhatsApp provider rejected the report."));
      const messageId = payload?.messages?.[0]?.id || null;
      await admin.from("whatsapp_daily_report_deliveries").update({
        status: "sent", message_id: messageId, sent_at: new Date().toISOString(),
        last_error: null, next_attempt_at: null, updated_at: new Date().toISOString()
      }).eq("id", claimId);
      outcomes.push({ business_id: businessId, status: "sent" });
    } catch (error) {
      const safeError = error instanceof Error ? error.message.slice(0, 500) : "Daily report delivery failed.";
      await admin.from("whatsapp_daily_report_deliveries").update({
        status: "failed", last_error: safeError,
        next_attempt_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        updated_at: new Date().toISOString()
      }).eq("id", claimId);
      outcomes.push({ business_id: setting.business_id, status: "failed", error: safeError });
    }
  }
  return Response.json({ processed: outcomes.length, outcomes });
});
