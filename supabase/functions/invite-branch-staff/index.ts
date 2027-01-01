import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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

const json = (
  status: number,
  body: Record<string, unknown>,
  origin: string | null,
) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
});

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const headers = corsHeaders(origin);
  const originAllowed = Boolean(origin && allowedOrigins.includes(origin));

  // Fail closed: an unset allowlist or unknown browser origin cannot call this function.
  if (!allowedOrigins.length || !originAllowed) {
    return json(403, { error: "This application origin is not allowed to use staff invitations." }, origin);
  }

  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { error: "Staff invitation service is not configured." }, origin);
  }

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json(401, { error: "Sign in required." }, origin);
  const token = authorization.slice(7);

  // Bound the actual UTF-8 request body before JSON parsing. Content-Length is
  // only an early rejection hint; streamed bytes remain authoritative.
  const maxBodyBytes = 16 * 1024;
  const declaredLength = Number(req.headers.get("Content-Length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
    return json(413, { error: "Request body is too large." }, origin);
  }
  if (!req.body) return json(400, { error: "Invalid JSON request." }, origin);

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBodyBytes) {
        await reader.cancel();
        return json(413, { error: "Request body is too large." }, origin);
      }
      chunks.push(value);
    }
  } catch {
    return json(400, { error: "Request body could not be read." }, origin);
  }

  const bodyBytes = new Uint8Array(totalBytes);
  let bodyOffset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, bodyOffset);
    bodyOffset += chunk.byteLength;
  }

  let input: {
    email?: string;
    businessId?: string;
    branchId?: string;
    role?: string;
    permissions?: Record<string, unknown>;
  };
  try {
    input = JSON.parse(new TextDecoder().decode(bodyBytes));
  } catch {
    return json(400, { error: "Invalid JSON request." }, origin);
  }

  const email = String(input.email || "").trim().toLowerCase();
  const businessId = String(input.businessId || "").trim();
  const branchId = String(input.branchId || "").trim();
  const role = String(input.role || "staff");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: "Enter a valid staff email." }, origin);
  if (!businessId || !branchId) return json(400, { error: "Business and branch are required." }, origin);
  if (!["staff", "manager", "admin"].includes(role)) return json(400, { error: "Invalid staff role." }, origin);

  const allowed = ["view", "create", "edit", "delete"];
  const permissions: Record<string, unknown> = {};
  for (const key of allowed) permissions[key] = input.permissions?.[key] === true;

  // Nested module grants are accepted only as literal booleans. Unknown keys are discarded.
  const inventoryActions = ["view", "create", "edit", "delete", "adjust_stock"];
  if (input.permissions?.inventory && typeof input.permissions.inventory === "object" && !Array.isArray(input.permissions.inventory)) {
    const inventoryInput = input.permissions.inventory as Record<string, unknown>;
    permissions.inventory = Object.fromEntries(
      inventoryActions.map((key) => [key, inventoryInput[key] === true]),
    );
  }

  const salesActions = ["create", "discount", "create_return", "confirm_refund_payout", "create_exchange"];
  const financialModules: Record<string, string[]> = {
    purchases: ["create"],
    expenses: ["create"],
    supplier_payments: ["create"],
    customer_payments: ["create"],
  };
  for (const [module, actions] of Object.entries(financialModules)) {
    const value = input.permissions?.[module];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const moduleInput = value as Record<string, unknown>;
      permissions[module] = Object.fromEntries(
        actions.map((key) => [key, moduleInput[key] === true]),
      );
    }
  }
  const cashRegisterActions = ["view", "request_cash_in", "request_cash_out", "approve", "reject"];
  const reportsActions = ["view", "export"];
  const customerStoreCreditActions = ["view_financials", "issue_store_credit", "redeem_store_credit"];
  if (input.permissions?.sales && typeof input.permissions.sales === "object" && !Array.isArray(input.permissions.sales)) {
    const salesInput = input.permissions.sales as Record<string, unknown>;
    permissions.sales = Object.fromEntries(
      salesActions.map((key) => [key, salesInput[key] === true]),
    );
  }

  if (input.permissions?.cash_register && typeof input.permissions.cash_register === "object" && !Array.isArray(input.permissions.cash_register)) {
    const cashInput = input.permissions.cash_register as Record<string, unknown>;
    permissions.cash_register = Object.fromEntries(
      cashRegisterActions.map((key) => [key, cashInput[key] === true]),
    );
  }

  if (input.permissions?.reports && typeof input.permissions.reports === "object" && !Array.isArray(input.permissions.reports)) {
    const reportsInput = input.permissions.reports as Record<string, unknown>;
    permissions.reports = Object.fromEntries(
      reportsActions.map((key) => [key, reportsInput[key] === true]),
    );
  }

  if (input.permissions?.customers && typeof input.permissions.customers === "object" && !Array.isArray(input.permissions.customers)) {
    const customerInput = input.permissions.customers as Record<string, unknown>;
    permissions.customers = Object.fromEntries(
      customerStoreCreditActions.map((key) => [key, customerInput[key] === true]),
    );
  }


  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !callerData.user) return json(401, { error: "Session is invalid or expired." }, origin);

  const { data: isAdmin, error: adminError } = await callerClient.rpc("is_business_admin", {
    target_business_id: businessId,
  });
  if (adminError || isAdmin !== true) return json(403, { error: "Only a business admin can invite branch staff." }, origin);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: branch, error: branchError } = await adminClient
    .from("branches")
    .select("id,business_id,is_active")
    .eq("id", branchId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (branchError || !branch) return json(404, { error: "Branch not found in this business." }, origin);
  if (branch.is_active !== true) {
    return json(409, { error: "Staff ko inactive branch par invite nahi kiya ja sakta. Pehle branch activate karein." }, origin);
  }

  // Staff login resolves the business group through businesses.group_id.
  // Validate this before creating an Auth invitation to avoid orphaned invites.
  const { data: business, error: businessError } = await adminClient
    .from("businesses")
    .select("id,group_id")
    .eq("id", businessId)
    .maybeSingle();
  if (businessError || !business) return json(404, { error: "Business not found." }, origin);
  if (!business.group_id) {
    return json(409, { error: "Is business ko staff invitation se pehle Al Syed Group se link karna zaroori hai." }, origin);
  }

  const redirectTo = Deno.env.get("STAFF_INVITE_REDIRECT_URL");
  const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
    email,
    redirectTo ? { redirectTo } : undefined,
  );
  if (inviteError || !invited.user) {
    return json(400, { error: inviteError?.message || "Staff invitation could not be sent." }, origin);
  }

  const { data: assignment, error: assignmentError } = await adminClient.rpc(
    "assign_branch_staff_membership",
    {
      p_business_id: businessId,
      p_branch_id: branchId,
      p_user_id: invited.user.id,
      p_role: role,
      p_permissions: permissions,
    },
  );

  if (assignmentError || assignment?.success !== true) {
    // The invitation may already have been emailed. Revoke the newly-created
    // Auth identity so an unassigned account cannot accept a broken invitation.
    const { error: cleanupError } = await adminClient.auth.admin.deleteUser(invited.user.id);
    return json(500, {
      error: cleanupError
        ? "Staff assignment failed and the pending invitation could not be revoked. An administrator must reconcile this account before retrying."
        : "Staff assignment failed. The pending invitation was revoked; resolve the assignment issue before retrying.",
    }, origin);
  }

  return json(200, { invited: true, userId: invited.user.id, email }, origin);
});
