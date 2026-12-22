export const DAILY_REPORT_TIME_ZONE = "Asia/Karachi";

function numeric(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

export function getZonedDateParts(value = new Date(), timeZone = DAILY_REPORT_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(value);
  return Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, part.value]));
}

export function isDailyReportDue(settings, value = new Date()) {
  if (!settings?.enabled || !/^\d{2}:\d{2}(:\d{2})?$/.test(String(settings.send_time || ""))) return false;
  const zone = settings.timezone || DAILY_REPORT_TIME_ZONE;
  let parts;
  try {
    parts = getZonedDateParts(value, zone);
  } catch {
    return false;
  }
  const nowMinute = Number(parts.hour) * 60 + Number(parts.minute);
  const [hour, minute] = String(settings.send_time).split(":").map(Number);
  return nowMinute >= hour * 60 + minute;
}

export function buildDailyWhatsAppReportText({ businessName, reportDate, sales, expenses, purchases, supplierPayments, returns, inventory, cash }) {
  const lines = [
    `Al Syed Business Suite — Daily Report`,
    `Shop: ${String(businessName || "Business").slice(0, 80)}`,
    `Date: ${reportDate}`,
    `Sales: Rs. ${numeric(sales?.total).toLocaleString("en-PK")}`,
    `Received: Rs. ${numeric(sales?.received).toLocaleString("en-PK")}`,
    `Customer dues: Rs. ${numeric(sales?.outstanding).toLocaleString("en-PK")}`,
    `Gross profit: Rs. ${numeric(sales?.profit).toLocaleString("en-PK")}`,
    `Expenses: Rs. ${numeric(expenses?.total).toLocaleString("en-PK")}`,
    `Net profit: Rs. ${(numeric(sales?.profit) - numeric(expenses?.total)).toLocaleString("en-PK")}`,
    `Orders: ${numeric(sales?.orders)}`,
    `Purchases: Rs. ${numeric(purchases?.total).toLocaleString("en-PK")}`,
    `Supplier paid: Rs. ${numeric(supplierPayments?.total).toLocaleString("en-PK")}`,
    `Returns: Rs. ${numeric(returns?.total).toLocaleString("en-PK")} (refund Rs. ${numeric(returns?.refunded).toLocaleString("en-PK")})`,
    `Stock alerts: ${numeric(inventory?.outOfStock)} out, ${numeric(inventory?.lowStock)} low`,
    `Cash ledger: ${cash?.available ? `In Rs. ${numeric(cash.in).toLocaleString("en-PK")} / Out Rs. ${numeric(cash.out).toLocaleString("en-PK")}` : "temporarily unavailable"}`,
    "This is an automated business summary. Open the app for full details."
  ];
  return lines.join("\n").slice(0, 1024);
}

export function buildWhatsAppTemplateRequest({ to, templateName, language, reportText }) {
  const recipient = String(to || "").replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(recipient)) throw new Error("WhatsApp recipient number is invalid.");
  if (!/^[a-z0-9_]{2,512}$/.test(String(templateName || ""))) throw new Error("Approved WhatsApp template name is required.");
  if (!/^[a-z]{2,3}_[A-Z]{2}$/.test(String(language || ""))) throw new Error("WhatsApp template language must be a locale such as en_US.");
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipient,
    type: "template",
    template: {
      name: templateName,
      language: { code: language },
      components: [{
        type: "body",
        parameters: [{ type: "text", text: String(reportText || "").slice(0, 1024) }]
      }]
    }
  };
}
