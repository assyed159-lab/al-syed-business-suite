const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "https://assyed159-lab.github.io")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function corsHeaders(origin: string | null) {
  const allowed = Boolean(origin && allowedOrigins.includes(origin));
  return {
    "Access-Control-Allow-Origin": allowed ? origin! : "null",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Cache-Control": "no-store"
  };
}

function json(body: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" }
  });
}

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin");
  if (!origin || !allowedOrigins.includes(origin)) {
    return json({ error: "This application origin is not allowed to review subscription payments" }, 403, origin);
  }

  const headers = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Server payment-review configuration is incomplete" }, 500, origin);
  }

  const authorization = request.headers.get("Authorization") || "";
  const accessToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";
  if (!accessToken) return json({ error: "Authentication required" }, 401, origin);

  let operatorResponse: Response;
  try {
    operatorResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` }
    });
  } catch {
    return json({ error: "Could not verify operator session" }, 502, origin);
  }
  if (!operatorResponse.ok) return json({ error: "Invalid or expired operator session" }, 401, origin);

  const operator = await operatorResponse.json();
  if (operator?.app_metadata?.platform_admin !== true) {
    return json({ error: "Trusted platform administrator access required" }, 403, origin);
  }

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return json({ error: "Invalid JSON request" }, 400, origin);
  }
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return json({ error: "Request body must be a JSON object" }, 400, origin);
  }
  const body = parsedBody as Record<string, unknown>;
  const action = typeof body.action === "string" ? body.action : "review";

  const serviceHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json"
  };
  if (action === "list_manual_shops") {
    const listUrl = new URL(`${supabaseUrl}/rest/v1/platform_manual_shop_registry`);
    listUrl.searchParams.set("select", "business_id,owner_email,owner_name,created_at,businesses(name),business_subscriptions(status,plan_code,current_period_ends_at,max_devices)");
    listUrl.searchParams.set("order", "created_at.desc");
    listUrl.searchParams.set("limit", "200");
    const response = await fetch(listUrl, { headers: serviceHeaders });
    if (!response.ok) return json({ error: "Manual shop list could not be loaded" }, 502, origin);
    return json(await response.json(), 200, origin);
  }

  if (action === "create_manual_shop") {
    const email = typeof body.owner_email === "string" ? body.owner_email.trim().toLowerCase() : "";
    const ownerName = typeof body.owner_name === "string" ? body.owner_name.trim() : "";
    const groupName = typeof body.group_name === "string" ? body.group_name.trim() : "";
    const businessName = typeof body.business_name === "string" ? body.business_name.trim() : "";
    const planCode = body.plan_code;
    const periodDays = body.period_days;
    const maxDevices = body.max_devices;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        ownerName.length < 2 || ownerName.length > 120 ||
        groupName.length < 2 || groupName.length > 120 ||
        businessName.length < 2 || businessName.length > 120 ||
        typeof planCode !== "string" || !["basic", "pro"].includes(planCode) ||
        typeof periodDays !== "number" || !Number.isInteger(periodDays) || periodDays < 1 || periodDays > 3660 ||
        typeof maxDevices !== "number" || !Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 100 ||
        body.cash_received !== true) {
      return json({ error: "Valid owner, shop, plan, duration and device details are required. Confirm cash receipt before registration." }, 400, origin);
    }

    const inviteRedirect = Deno.env.get("APP_AUTH_REDIRECT_URL") || `${origin}/al-syed-business-suite/`;
    let inviteRedirectOrigin = "";
    try { inviteRedirectOrigin = new URL(inviteRedirect).origin; } catch { /* rejected below */ }
    if (!allowedOrigins.includes(inviteRedirectOrigin)) {
      return json({ error: "Owner invitation redirect is not in the allowed application origins" }, 500, origin);
    }
    let inviteResponse: Response;
    try {
      inviteResponse = await fetch(`${supabaseUrl}/auth/v1/invite?redirect_to=${encodeURIComponent(inviteRedirect)}`, {
        method: "POST",
        headers: serviceHeaders,
        body: JSON.stringify({ email, data: { full_name: ownerName, onboarding_type: "platform_manual_shop_owner" } })
      });
    } catch {
      return json({ error: "Owner invitation service is unavailable" }, 502, origin);
    }
    const inviteText = await inviteResponse.text();
    let invited: Record<string, unknown> = {};
    try { invited = inviteText ? JSON.parse(inviteText) : {}; } catch { invited = {}; }
    const ownerId = typeof invited.id === "string" ? invited.id : "";
    if (!inviteResponse.ok || !ownerId) {
      const reason = typeof invited.msg === "string" ? invited.msg : "Owner invitation could not be sent. Check whether this email already has an account.";
      return json({ error: reason }, inviteResponse.status >= 400 && inviteResponse.status < 500 ? 400 : 502, origin);
    }

    let provisionResponse: Response;
    try {
      provisionResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/provision_platform_manual_shop`, {
        method: "POST",
        headers: serviceHeaders,
        body: JSON.stringify({
          p_owner_user_id: ownerId, p_owner_email: email, p_owner_name: ownerName,
          p_group_name: groupName, p_business_name: businessName, p_plan_code: planCode,
          p_period_days: periodDays, p_max_devices: maxDevices, p_operator_id: operator.id
        })
      });
    } catch {
      provisionResponse = new Response("{}", { status: 502 });
    }
    const provisionText = await provisionResponse.text();
    let provisioned: unknown = null;
    try { provisioned = provisionText ? JSON.parse(provisionText) : null; } catch { provisioned = null; }
    if (!provisionResponse.ok || !(provisioned as { success?: boolean })?.success) {
      // Confirm the Auth rollback before telling the operator it is safe to retry.
      let invitationRevoked = false;
      try {
        const rollbackResponse = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(ownerId)}`, {
          method: "DELETE", headers: serviceHeaders
        });
        invitationRevoked = rollbackResponse.ok;
      } catch {
        invitationRevoked = false;
      }
      return invitationRevoked
        ? json({
            error: "Shop provisioning failed. The newly created owner invitation was successfully revoked; verify the shop list before retrying.",
            invitation_revoked: true,
            retry_requires_shop_list_check: true
          }, 502, origin)
        : json({
            error: "Shop provisioning failed and the owner invitation could not be confirmed as revoked. Do not retry this email yet; verify the pending Auth user and manual shop registry with the platform administrator.",
            invitation_revoked: false,
            manual_reconciliation_required: true
          }, 502, origin);
    }
    return json({ ...(provisioned as Record<string, unknown>), owner_email: email, invitation_sent: true }, 200, origin);
  }

  if (action === "set_manual_shop_license") {
    const businessId = typeof body.business_id === "string" ? body.business_id.trim() : "";
    const status = body.status;
    const periodDays = body.period_days;
    const maxDevices = body.max_devices;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(businessId) ||
        typeof status !== "string" || !["active", "suspended"].includes(status) ||
        (status === "active" && (
          typeof periodDays !== "number" || !Number.isInteger(periodDays) || periodDays < 1 || periodDays > 3660 ||
          typeof maxDevices !== "number" || !Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 100
        ))) {
      return json({ error: "Manual shop license details are invalid" }, 400, origin);
    }
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/set_platform_manual_shop_license`, {
      method: "POST", headers: serviceHeaders,
      body: JSON.stringify({
        p_business_id: businessId, p_status: status,
        p_period_days: status === "active" ? periodDays : null,
        p_max_devices: status === "active" ? maxDevices : null,
        p_operator_id: operator.id
      })
    });
    const text = await response.text();
    let result: unknown = null;
    try { result = text ? JSON.parse(text) : null; } catch { result = null; }
    if (!response.ok) return json({ error: "Manual shop license update failed" }, 502, origin);
    return json(result, 200, origin);
  }

  if (action === "list_pending") {
    const pendingUrl = new URL(`${supabaseUrl}/rest/v1/business_subscription_payments`);
    pendingUrl.searchParams.set("select", "id,business_id,requested_plan,amount,currency,payment_method,payment_reference,payer_note,status,created_at");
    pendingUrl.searchParams.set("status", "eq.pending");
    pendingUrl.searchParams.set("order", "created_at.asc");
    pendingUrl.searchParams.set("limit", "100");
    let pendingResponse: Response;
    try {
      pendingResponse = await fetch(pendingUrl, {
        headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` }
      });
    } catch {
      return json({ error: "Pending payment list is unavailable" }, 502, origin);
    }
    if (!pendingResponse.ok) return json({ error: "Pending payment list could not be loaded" }, 502, origin);
    const pendingRows = await pendingResponse.json();
    const businessIds = [...new Set((Array.isArray(pendingRows) ? pendingRows : []).map((row) => row.business_id).filter((id) => typeof id === "string"))];
    let businessNames = new Map<string, string>();
    if (businessIds.length) {
      const businessUrl = new URL(`${supabaseUrl}/rest/v1/businesses`);
      businessUrl.searchParams.set("select", "id,name");
      businessUrl.searchParams.set("id", `in.(${businessIds.join(",")})`);
      const businessResponse = await fetch(businessUrl, {
        headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` }
      });
      if (businessResponse.ok) {
        const businesses = await businessResponse.json();
        businessNames = new Map((Array.isArray(businesses) ? businesses : []).map((row) => [row.id, row.name]));
      }
    }
    return json((Array.isArray(pendingRows) ? pendingRows : []).map((row) => ({
      ...row, business_name: businessNames.get(row.business_id) || null
    })), 200, origin);
  }
  if (action !== "review") return json({ error: "Unknown subscription review action" }, 400, origin);

  const paymentId = typeof body.payment_id === "string" ? body.payment_id.trim() : "";
  const decision = body.decision;
  if (body.admin_note !== undefined && body.admin_note !== null && typeof body.admin_note !== "string") {
    return json({ error: "Admin note must be text" }, 400, origin);
  }
  const adminNote = typeof body.admin_note === "string" ? body.admin_note.trim() : null;
  const verifiedAmount = body.verified_amount;
  const periodDays = body.period_days;
  const maxDevices = body.max_devices;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(paymentId)) {
    return json({ error: "A valid payment request ID is required" }, 400, origin);
  }
  if (decision !== "approved" && decision !== "rejected") {
    return json({ error: "Decision must be approved or rejected" }, 400, origin);
  }
  if (adminNote && adminNote.length > 500) return json({ error: "Admin note is too long" }, 400, origin);
  if (decision === "approved" && (
    typeof verifiedAmount !== "number" || !Number.isFinite(verifiedAmount) || verifiedAmount <= 0 ||
    typeof periodDays !== "number" || !Number.isInteger(periodDays) || periodDays < 1 || periodDays > 3660 ||
    typeof maxDevices !== "number" || !Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 100
  )) {
    return json({ error: "Approval requires valid verified_amount, period_days and max_devices" }, 400, origin);
  }

  let reviewResponse: Response;
  try {
    reviewResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/review_business_subscription_payment`, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        p_payment_id: paymentId,
        p_decision: decision,
        p_reviewer_id: operator.id,
        p_admin_note: adminNote,
        p_verified_amount: decision === "approved" ? verifiedAmount : null,
        p_period_days: decision === "approved" ? periodDays : null,
        p_max_devices: decision === "approved" ? maxDevices : null
      })
    });
  } catch {
    return json({ error: "Payment review service is unavailable" }, 502, origin);
  }

  const resultText = await reviewResponse.text();
  let result: unknown = null;
  try { result = resultText ? JSON.parse(resultText) : null; } catch { result = null; }
  if (!reviewResponse.ok) {
    const message = typeof (result as { message?: unknown })?.message === "string"
      ? (result as { message: string }).message
      : "Payment review could not be completed";
    return json({ error: message }, reviewResponse.status >= 400 && reviewResponse.status < 500 ? 400 : 502, origin);
  }

  return json(result, 200, origin);
});
