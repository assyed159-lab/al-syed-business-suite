const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store"
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Server payment-review configuration is incomplete" }, 500);
  }

  const authorization = request.headers.get("Authorization") || "";
  const accessToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";
  if (!accessToken) return json({ error: "Authentication required" }, 401);

  let operatorResponse: Response;
  try {
    operatorResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` }
    });
  } catch {
    return json({ error: "Could not verify operator session" }, 502);
  }
  if (!operatorResponse.ok) return json({ error: "Invalid or expired operator session" }, 401);

  const operator = await operatorResponse.json();
  if (operator?.app_metadata?.platform_admin !== true) {
    return json({ error: "Trusted platform administrator access required" }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON request" }, 400);
  }

  const paymentId = typeof body.payment_id === "string" ? body.payment_id.trim() : "";
  const decision = body.decision;
  const adminNote = typeof body.admin_note === "string" ? body.admin_note.trim() : null;
  const verifiedAmount = body.verified_amount;
  const periodDays = body.period_days;
  const maxDevices = body.max_devices;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(paymentId)) {
    return json({ error: "A valid payment request ID is required" }, 400);
  }
  if (decision !== "approved" && decision !== "rejected") {
    return json({ error: "Decision must be approved or rejected" }, 400);
  }
  if (adminNote && adminNote.length > 500) return json({ error: "Admin note is too long" }, 400);
  if (decision === "approved" && (
    typeof verifiedAmount !== "number" || !Number.isFinite(verifiedAmount) || verifiedAmount <= 0 ||
    typeof periodDays !== "number" || !Number.isInteger(periodDays) || periodDays < 1 || periodDays > 3660 ||
    typeof maxDevices !== "number" || !Number.isInteger(maxDevices) || maxDevices < 1 || maxDevices > 100
  )) {
    return json({ error: "Approval requires valid period_days and max_devices" }, 400);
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
    return json({ error: "Payment review service is unavailable" }, 502);
  }

  const resultText = await reviewResponse.text();
  let result: unknown = null;
  try { result = resultText ? JSON.parse(resultText) : null; } catch { result = null; }
  if (!reviewResponse.ok) {
    const message = typeof (result as { message?: unknown })?.message === "string"
      ? (result as { message: string }).message
      : "Payment review could not be completed";
    return json({ error: message }, reviewResponse.status >= 400 && reviewResponse.status < 500 ? 400 : 502);
  }

  return json(result);
});
