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
