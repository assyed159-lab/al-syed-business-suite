import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasTrustedPlatformAdminClaim, validateDeviceRequest } from "./security.ts";

const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "https://assyed159-lab.github.io")
  .split(",").map((value) => value.trim()).filter(Boolean);

function reply(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": origin && allowedOrigins.includes(origin) ? origin : "null",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-token",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Content-Type": "application/json",
      "Vary": "Origin",
    },
  });
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (!origin || !allowedOrigins.includes(origin)) return reply(403, { error: "Application origin is not allowed." }, origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers: {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-token",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  }});
  if (req.method !== "POST") return reply(405, { error: "Method not allowed." }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return reply(503, { error: "Device licensing is not configured." }, origin);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return reply(401, { error: "Sign in required." }, origin);
  const token = authorization.slice(7);
  if (!token || token.length > 8192) return reply(401, { error: "Invalid session." }, origin);

  let raw: unknown;
  try {
    const body = await req.text();
    if (new TextEncoder().encode(body).byteLength > 8192) return reply(413, { error: "Request too large." }, origin);
    raw = JSON.parse(body);
  } catch { return reply(400, { error: "Invalid JSON request." }, origin); }
  const input = validateDeviceRequest(raw);
  if (!input) return reply(400, { error: "Device request is invalid." }, origin);

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await caller.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "Session is invalid or expired." }, origin);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const user = authData.user;
  const platformAdmin = hasTrustedPlatformAdminClaim(user);

  const [{ data: membership }, { data: groupMembership }] = await Promise.all([
    admin.from("business_members").select("role").eq("business_id", input.businessId).eq("user_id", user.id).maybeSingle(),
    admin.from("businesses").select("group_id").eq("id", input.businessId).maybeSingle()
      .then(async ({ data }) => data?.group_id
        ? await admin.from("business_group_members").select("role").eq("group_id", data.group_id).eq("user_id", user.id).maybeSingle()
        : { data: null }),
  ]);
  const role = membership?.role || groupMembership?.role || null;
  const canManage = platformAdmin || role === "owner" || role === "admin";
  const isMember = Boolean(role);

  if (input.action === "enroll") {
    if (!isMember) return reply(403, { error: "You are not a member of this shop." }, origin);
    const { data: subscription, error: subscriptionError } = await admin
      .from("business_subscriptions")
      .select("max_devices")
      .eq("business_id", input.businessId)
      .maybeSingle();
    if (subscriptionError || !subscription) return reply(403, { error: "Shop subscription is not configured. Contact Al Syed support." }, origin);

    const { data: existing, error: existingError } = await admin.from("business_devices")
      .select("id,revoked_at").eq("business_id", input.businessId).eq("device_id", input.deviceId!).maybeSingle();
    if (existingError) return reply(503, { error: "Device registration could not be checked." }, origin);
    if (existing?.revoked_at) return reply(403, { error: "This device was revoked. Ask the shop administrator to register a replacement." }, origin);

    if (!existing) {
      const { count, error: countError } = await admin.from("business_devices")
        .select("id", { count: "exact", head: true })
        .eq("business_id", input.businessId).is("revoked_at", null);
      if (countError) return reply(503, { error: "Device limit could not be checked." }, origin);
      if ((count || 0) >= subscription.max_devices) {
        return reply(409, { error: `This shop has reached its ${subscription.max_devices}-device limit. Ask the shop administrator to revoke an unused device.` }, origin);
      }
    }

    const rawDeviceToken = newToken();
    const tokenHash = await sha256(rawDeviceToken);
    const values = {
      business_id: input.businessId,
      user_id: user.id,
      device_id: input.deviceId!,
      device_name: input.deviceName!,
      token_hash: tokenHash,
      last_seen_at: new Date().toISOString(),
    };
    const { error: saveError } = existing
      ? await admin.from("business_devices").update(values).eq("id", existing.id)
      : await admin.from("business_devices").insert(values);
    if (saveError) {
      console.error("Device enrollment failed:", saveError.message);
      return reply(503, { error: "Device could not be registered." }, origin);
    }
    return reply(200, { enrolled: true, token: rawDeviceToken, deviceId: input.deviceId }, origin);
  }

  if (!canManage) return reply(403, { error: "Only a shop owner, administrator or trusted platform administrator can manage devices." }, origin);

  if (input.action === "list") {
    const { data, error } = await admin.from("business_devices")
      .select("id,device_id,user_id,device_name,created_at,last_seen_at,revoked_at")
      .eq("business_id", input.businessId).order("created_at", { ascending: true }).limit(100);
    if (error) return reply(503, { error: "Device list could not be loaded." }, origin);
    return reply(200, { devices: data || [] }, origin);
  }

  const { data: device, error: deviceError } = await admin.from("business_devices")
    .select("id").eq("business_id", input.businessId).eq("device_id", input.deviceId!).maybeSingle();
  if (deviceError || !device) return reply(404, { error: "Device not found." }, origin);
  const { error: revokeError } = await admin.from("business_devices")
    .update({ revoked_at: new Date().toISOString(), token_hash: await sha256(newToken()) })
    .eq("id", device.id);
  if (revokeError) return reply(503, { error: "Device could not be revoked." }, origin);
  return reply(200, { revoked: true }, origin);
});
