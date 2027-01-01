import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasTrustedPlatformAdminClaim } from "../admin-activate-business-subscription/security.ts";

const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "https://assyed159-lab.github.io")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

function respond(status: number, body: Record<string, unknown>, origin: string | null) {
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
  if (!origin || !allowedOrigins.includes(origin)) return respond(403, { error: "Application origin is not allowed." }, origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers: {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin",
  }});
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return respond(503, { error: "Shop status service is not configured." }, origin);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return respond(401, { error: "Sign in required." }, origin);
  const token = authorization.slice(7);
  if (!token || token.length > 8192) return respond(401, { error: "Invalid session." }, origin);

  let input: unknown;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return respond(413, { error: "Request is too large." }, origin);
    input = JSON.parse(raw);
  } catch {
    return respond(400, { error: "Invalid JSON request." }, origin);
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return respond(400, { error: "Invalid request." }, origin);
  const body = input as Record<string, unknown>;
  const businessId = String(body.businessId || "");
  const action = String(body.action || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(businessId)
      || !["suspend", "reactivate"].includes(action)) {
    return respond(400, { error: "Select a valid shop and action." }, origin);
  }

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await caller.auth.getUser(token);
  if (error || !data.user) return respond(401, { error: "Session is invalid or expired." }, origin);
  if (!hasTrustedPlatformAdminClaim(data.user)) return respond(403, { error: "Trusted platform administrator access required." }, origin);

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: result, error: rpcError } = await admin.rpc("set_platform_business_subscription_status", {
    p_business_id: businessId,
    p_action: action,
    p_admin_user_id: data.user.id,
  });
  if (rpcError || !result) {
    console.error("Platform shop status update failed:", rpcError?.message || "No result.");
    return respond(400, { error: "Shop status could not be updated. Check current subscription state." }, origin);
  }
  return respond(200, { updated: true, result }, origin);
});
