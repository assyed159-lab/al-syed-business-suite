import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  hasTrustedPlatformAdminClaim,
  validateExistingOwnerProvisionInput,
} from "./security.ts";

const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "https://assyed159-lab.github.io")
  .split(",").map((value) => value.trim()).filter(Boolean);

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
  if (!origin || !allowedOrigins.includes(origin)) {
    return respond(403, { error: "Application origin is not allowed." }, origin);
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  }});
  if (req.method !== "POST") return respond(405, { error: "Method not allowed." }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond(503, { error: "Existing-owner provisioning is not configured." }, origin);
  }

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return respond(401, { error: "Sign in required." }, origin);
  const token = authorization.slice(7);
  if (!token || token.length > 8192) return respond(401, { error: "Invalid session." }, origin);

  let raw: unknown;
  try {
    const body = await req.text();
    if (new TextEncoder().encode(body).byteLength > 8192) return respond(413, { error: "Request is too large." }, origin);
    raw = JSON.parse(body);
  } catch {
    return respond(400, { error: "Invalid JSON request." }, origin);
  }
  const input = validateExistingOwnerProvisionInput(raw);
  if (!input) return respond(400, { error: "Enter a valid request ID, confirmed owner email, owner name and shop name." }, origin);

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await caller.auth.getUser(token);
  if (authError || !authData.user) return respond(401, { error: "Session is invalid or expired." }, origin);
  if (!hasTrustedPlatformAdminClaim(authData.user)) {
    return respond(403, { error: "Only a trusted Al Syed platform administrator can provision an existing owner." }, origin);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("provision_existing_business_owner", {
    p_request_id: input.requestId,
    p_owner_email: input.email,
    p_owner_name: input.ownerName,
    p_business_name: input.businessName,
    p_admin_user_id: authData.user.id,
  });
  if (error || !data?.business_id) {
    console.error("Existing-owner shop provisioning failed:", error?.message || "No business ID returned.");
    const missingOwner = error?.code === "P0002";
    return respond(missingOwner ? 404 : 400, {
      error: missingOwner
        ? "Confirmed account not found. Send an owner invitation first."
        : "Shop could not be provisioned. Verify the owner and shop details.",
    }, origin);
  }
  return respond(200, {
    created: true,
    reused: data.reused === true,
    businessId: data.business_id,
    ownerUserId: data.owner_user_id,
    subscriptionStatus: data.subscription_status,
    message: data.reused === true
      ? "Existing shop registration was safely recovered."
      : "Shop registered. Record the verified payment to activate it; no free trial was granted.",
  }, origin);
});
