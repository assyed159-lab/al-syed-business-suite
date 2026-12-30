import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  hasTrustedPlatformAdminClaim,
  validateManualPaymentInput,
} from "./security.ts";

const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "https://assyed159-lab.github.io")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

function corsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && allowedOrigins.includes(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (!origin || !allowedOrigins.includes(origin)) {
    return json(403, { error: "This application origin is not allowed." }, origin);
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(503, { error: "Subscription approval service is not configured." }, origin);
  }

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json(401, { error: "Sign in required." }, origin);
  const token = authorization.slice(7);
  if (!token || token.length > 8192) return json(401, { error: "Invalid session." }, origin);

  let raw: unknown;
  try {
    const body = await req.text();
    if (new TextEncoder().encode(body).byteLength > 16_384) {
      return json(413, { error: "Request is too large." }, origin);
    }
    raw = JSON.parse(body);
  } catch {
    return json(400, { error: "Invalid JSON request." }, origin);
  }
  const input = validateManualPaymentInput(raw);
  if (!input) return json(400, { error: "Payment amount, method, reference, plan or duration is invalid." }, origin);

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !callerData.user) return json(401, { error: "Session is invalid or expired." }, origin);
  if (!hasTrustedPlatformAdminClaim(callerData.user)) {
    return json(403, { error: "Only an authorized Al Syed platform administrator can approve payments." }, origin);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: paymentId, error: paymentError } = await adminClient.rpc(
    "approve_platform_subscription_payment",
    {
      p_request_id: input.requestId,
      p_business_id: input.businessId,
      p_plan_code: input.planCode,
      p_amount_pkr: input.amountPkr,
      p_payment_method: input.paymentMethod,
      p_payment_reference: input.paymentReference,
      p_duration_days: input.durationDays,
      p_admin_user_id: callerData.user.id,
    },
  );
  if (paymentError || !paymentId) {
    console.error("Manual subscription approval failed:", paymentError?.message || "No payment ID returned.");
    return json(400, { error: "Payment approval could not be completed. Verify the shop and payment details." }, origin);
  }

  const { data: subscription, error: subscriptionError } = await adminClient
    .from("business_subscriptions")
    .select("plan_code,status,current_period_starts_at,current_period_ends_at")
    .eq("business_id", input.businessId)
    .maybeSingle();
  return json(200, {
    approved: true,
    paymentId,
    subscription: subscriptionError ? null : subscription,
    message: "Payment approved and subscription updated.",
  }, origin);
});
