import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  hasTrustedPlatformAdminClaim,
  validateOwnerInviteInput,
} from "./security.ts";

const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "https://assyed159-lab.github.io")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function corsHeaders(origin: string | null) {
  const allowed = Boolean(origin && allowedOrigins.includes(origin));
  return {
    "Access-Control-Allow-Origin": allowed ? origin! : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const headers = corsHeaders(origin);
  const originAllowed = Boolean(origin && allowedOrigins.includes(origin));
  if (!allowedOrigins.length || !originAllowed) {
    return json(403, { error: "This application origin is not allowed." }, origin);
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(503, { error: "Owner invitation service is not configured." }, origin);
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
  const input = validateOwnerInviteInput(raw);
  if (!input) return json(400, { error: "Enter a valid owner name, business name and email address." }, origin);

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !callerData.user) return json(401, { error: "Session is invalid or expired." }, origin);
  if (!hasTrustedPlatformAdminClaim(callerData.user)) {
    return json(403, { error: "Only an authorized Al Syed platform administrator can invite a shop owner." }, origin);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: invitationAllowed, error: guardError } = await adminClient.rpc(
    "consume_platform_admin_invitation_slot",
    { p_admin_user_id: callerData.user.id, p_target_email: input.email },
  );
  if (guardError) {
    console.error("Owner invitation guard failed:", guardError.message);
    return json(503, { error: "Owner invitation protection is temporarily unavailable." }, origin);
  }
  if (invitationAllowed !== true) {
    return json(429, { error: "Invitation limit reached. Try again later." }, origin);
  }

  const redirectTo = Deno.env.get("OWNER_INVITE_REDIRECT_URL");
  const inviteOptions = {
    data: {
      full_name: input.ownerName,
      business_name: input.businessName,
      group_name: "Al Syed Group",
      onboarding_type: "business_owner",
    },
    ...(redirectTo ? { redirectTo } : {}),
  };
  const { error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
    input.email,
    inviteOptions,
  );
  if (inviteError) {
    // Do not leak whether an address already belongs to an account.
    return json(400, { error: "Owner invitation could not be sent. Verify the email and account status." }, origin);
  }

  return json(202, {
    invited: true,
    requiresEmailConfirmation: true,
    message: "Invitation sent. The owner must accept/confirm the email before the database provisions the business and 14-day trial.",
  }, origin);
});
