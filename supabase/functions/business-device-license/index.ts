import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { deriveDeviceToken, hasTrustedPlatformAdminClaim, shouldReleaseNewDeviceSlotAfterTokenFailure, validateDeviceRequest } from "./security.ts";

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
  const deviceTokenSecret = Deno.env.get("DEVICE_TOKEN_SECRET");
  if (!supabaseUrl || !anonKey || !serviceKey || !deviceTokenSecret || deviceTokenSecret.length < 32) {
    return reply(503, { error: "Device licensing is not configured." }, origin);
  }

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

    // The database RPC enforces the subscription device limit and allows only an
    // owner/admin to claim a new slot. Staff may reuse an already-active slot.
    const { data: activation, error: activationError } = await caller.rpc(
      "activate_business_device",
      {
        p_business_id: input.businessId,
        p_device_id: input.deviceId,
        p_device_name: input.deviceName,
      },
    );
    if (activationError || activation?.licensed !== true) {
      const status = activationError?.code === "42501" ? 403 : 409;
      return reply(status, { error: activationError?.message || "Device activation was not confirmed." }, origin);
    }

    const rawDeviceToken = await deriveDeviceToken(deviceTokenSecret, input.businessId, input.deviceId!, user.id);
    const tokenHash = await sha256(rawDeviceToken);
    const { error: saveError } = await admin.from("business_device_tokens").upsert({
      business_id: input.businessId,
      device_id: input.deviceId!,
      user_id: user.id,
      token_hash: tokenHash,
      last_seen_at: new Date().toISOString(),
      revoked_at: null,
    }, { onConflict: "business_id,device_id" });
    if (saveError) {
      console.error("Device token registration failed:", saveError.message);
      // Do not strand a newly allocated license slot when its token could not
      // be stored. Existing shared-device slots are deliberately left active.
      if (shouldReleaseNewDeviceSlotAfterTokenFailure(activation)) {
        const { error: rollbackError } = await caller.rpc("deactivate_business_device", {
          p_business_id: input.businessId,
          p_device_id: input.deviceId!,
        });
        if (rollbackError) {
          console.error("New device slot rollback failed:", rollbackError.message);
        }
      }
      return reply(503, { error: "Device session could not be licensed. Try again; contact the shop administrator if the device slot remains occupied." }, origin);
    }
    return reply(200, { enrolled: true, token: rawDeviceToken, deviceId: input.deviceId }, origin);
  }

  if (!canManage) return reply(403, { error: "Only a shop owner, administrator or trusted platform administrator can manage devices." }, origin);

  if (input.action === "list") {
    const { data, error } = await admin.from("business_device_activations")
      .select("id,device_id,device_name,activated_by,activated_at,last_seen_at,is_active")
      .eq("business_id", input.businessId).order("activated_at", { ascending: true }).limit(100);
    if (error) return reply(503, { error: "Device list could not be loaded." }, origin);
    const { data: tokens, error: tokenError } = await admin.from("business_device_tokens")
      .select("device_id,user_id,last_seen_at,revoked_at")
      .eq("business_id", input.businessId);
    if (tokenError) return reply(503, { error: "Device session details could not be loaded." }, origin);
    const byDevice = new Map((tokens || []).map((item) => [item.device_id, item]));
    return reply(200, {
      devices: (data || []).map((item) => ({
        ...item,
        session: byDevice.get(item.device_id) || null,
      })),
    }, origin);
  }

  if (platformAdmin) {
    const { error: activationError } = await admin.from("business_device_activations")
      .update({ is_active: false, last_seen_at: new Date().toISOString() })
      .eq("business_id", input.businessId).eq("device_id", input.deviceId!);
    if (activationError) return reply(503, { error: "Device could not be deactivated." }, origin);
    const { error: tokenError } = await admin.from("business_device_tokens")
      .update({ revoked_at: new Date().toISOString(), token_hash: await sha256(newToken()) })
      .eq("business_id", input.businessId).eq("device_id", input.deviceId!);
    if (tokenError) return reply(503, { error: "Device token could not be revoked." }, origin);
    return reply(200, { revoked: true }, origin);
  }

  const { data: deactivation, error: deactivationError } = await caller.rpc(
    "deactivate_business_device",
    { p_business_id: input.businessId, p_device_id: input.deviceId },
  );
  if (deactivationError || deactivation?.success !== true) {
    return reply(403, { error: deactivationError?.message || "Device revocation was not confirmed." }, origin);
  }
  return reply(200, { revoked: true }, origin);

});
