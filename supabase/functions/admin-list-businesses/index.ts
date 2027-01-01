import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasTrustedPlatformAdminClaim } from "../admin-activate-business-subscription/security.ts";

const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "https://assyed159-lab.github.io")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

function response(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": origin && allowedOrigins.includes(origin) ? origin : "null",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Content-Type": "application/json",
      "Vary": "Origin",
    },
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (!origin || !allowedOrigins.includes(origin)) return response(403, { error: "This application origin is not allowed." }, origin);
  if (req.method === "OPTIONS") return new Response("ok", {
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    },
  });
  if (req.method !== "POST") return response(405, { error: "Method not allowed." }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return response(503, { error: "Platform directory is not configured." }, origin);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return response(401, { error: "Sign in required." }, origin);
  const token = authorization.slice(7);
  if (!token || token.length > 8192) return response(401, { error: "Invalid session." }, origin);

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !callerData.user) return response(401, { error: "Session is invalid or expired." }, origin);
  if (!hasTrustedPlatformAdminClaim(callerData.user)) return response(403, { error: "Platform administrator access required." }, origin);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: businesses, error: businessError } = await adminClient
    .from("businesses").select("id,name,group_id").order("name", { ascending: true }).limit(500);
  if (businessError) {
    console.error("Platform business directory query failed:", businessError.message);
    return response(503, { error: "Business directory could not be loaded." }, origin);
  }
  const ids = (businesses || []).map((business) => business.id);
  let subscriptions: Record<string, unknown>[] = [];
  if (ids.length) {
    const { data, error } = await adminClient
      .from("business_subscriptions")
      .select("business_id,plan_code,status,trial_ends_at,current_period_ends_at,max_devices")
      .in("business_id", ids);
    if (error) {
      console.error("Platform subscription directory query failed:", error.message);
      return response(503, { error: "Subscription records could not be loaded." }, origin);
    }
    subscriptions = data || [];
  }
  const byBusiness = new Map(subscriptions.map((item) => [item.business_id, item]));
  return response(200, {
    businesses: (businesses || []).map((business) => ({
      id: business.id,
      name: business.name,
      groupId: business.group_id,
      subscription: byBusiness.get(business.id) || null,
    })),
  }, origin);
});
