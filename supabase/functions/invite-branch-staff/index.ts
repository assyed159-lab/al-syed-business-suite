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

  let input: {
    email?: string;
    businessId?: string;
    branchId?: string;
    role?: string;
    permissions?: Record<string, unknown>;
  };
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json(400, { error: "Request body must be a JSON object." }, origin);
    }
    input = parsed as typeof input;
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

  const permissionCatalog: Record<string, string[]> = {
    dashboard: ["view"],
    sales: ["view", "create", "edit", "delete", "discount", "create_return", "confirm_refund_payout", "create_exchange"],
    inventory: ["view", "create", "edit", "delete", "adjust_stock"],
    purchases: ["view", "create"],
    customers: ["view", "create", "edit", "collect_payment", "issue_store_credit", "redeem_store_credit"],
    suppliers: ["view", "create", "edit", "delete", "record_supplier_payment"],
    expenses: ["view", "create"],
    cash_register: ["view", "opening_balance", "close_day", "request_cash_in", "request_cash_out"],
    invoices: ["view", "share"],
    vouchers: ["view", "create", "edit", "delete", "redeem"],
    reports: ["view", "export"],
    branches: ["view"],
  };
  const permissions: Record<string, Record<string, boolean>> = {};
  for (const [module, actions] of Object.entries(permissionCatalog)) {
    const supplied = input.permissions?.[module] as Record<string, unknown> | undefined;
    permissions[module] = {};
    for (const action of actions) {
      permissions[module][action] =
        Boolean(supplied && typeof supplied === "object" && supplied[action] === true);
    }
  }

  // Branch listing is required to load the staff member's assigned branch.
  // Reject this configuration before creating an Auth invitation.
  if (permissions.branches?.view !== true) {
    return json(400, { error: "Branch view access is required for staff accounts." }, origin);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
        "x-client-info": req.headers.get("x-client-info") || "",
      },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !callerData.user) return json(401, { error: "Session is invalid or expired." }, origin);

  const { data: deviceSessionValid, error: deviceSessionError } = await callerClient.rpc(
    "validate_business_device_session",
    { p_business_id: businessId },
  );
  if (deviceSessionError || deviceSessionValid !== true) {
    return json(403, { error: "An active licensed device session is required to invite staff." }, origin);
  }

  const { data: isAdmin, error: adminError } = await callerClient.rpc("is_business_admin", {
    target_business_id: businessId,
  });
  if (adminError || isAdmin !== true) return json(403, { error: "Only a business admin can invite branch staff." }, origin);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    global: {
      headers: {
        "x-client-info": req.headers.get("x-client-info") || "",
      },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: branch, error: branchError } = await adminClient
    .from("branches")
    .select("id,business_id")
    .eq("id", branchId)
    .eq("business_id", businessId)
    .eq("is_active", true)
    .maybeSingle();
  if (branchError || !branch) return json(404, { error: "Branch not found in this business." }, origin);

  const redirectTo = Deno.env.get("STAFF_INVITE_REDIRECT_URL");
  const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
    email,
    redirectTo ? { redirectTo } : undefined,
  );
  if (inviteError || !invited.user) {
    return json(400, { error: inviteError?.message || "Staff invitation could not be sent." }, origin);
  }

  const { data: assignment, error: assignmentError } = await adminClient.rpc(
    "assign_branch_staff_membership_with_device_session",
    {
      p_business_id: businessId,
      p_branch_id: branchId,
      p_user_id: invited.user.id,
      p_role: role,
      p_permissions: permissions,
      p_actor_user_id: callerData.user.id,
    },
  );

  if (assignmentError || assignment?.success !== true) {
    // Auth invitations are created before the database assignment. If the
    // assignment fails, remove the unassigned Auth user so a failed invite
    // does not leave an orphan account or a still-valid invitation link.
    const { error: cleanupError } = await adminClient.auth.admin.deleteUser(invited.user.id);
    return json(500, {
      error: cleanupError
        ? "Staff assignment failed and the pending Auth invitation could not be removed. An administrator must reconcile this account."
        : "Staff assignment failed. The pending Auth invitation was cancelled.",
      invitedUserId: cleanupError ? invited.user.id : undefined,
      assignmentError: assignmentError?.message || "Assignment was not confirmed.",
      cleanupError: cleanupError?.message,
    }, origin);
  }

  return json(200, { invited: true, userId: invited.user.id, email }, origin);
});
