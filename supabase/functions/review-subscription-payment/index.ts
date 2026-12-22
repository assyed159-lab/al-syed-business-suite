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

function escapeHtml(value: unknown) {
  const entities: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  };
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character] || character);
}

type ActivationEmailResult = { status: string; error?: string };

async function sendOnlineActivationEmail(
  supabaseUrl: string,
  serviceRoleKey: string,
  payment: Record<string, unknown>,
  businessId: string
): Promise<ActivationEmailResult> {
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json"
  };
  const businessResponse = await fetch(
    `${supabaseUrl}/rest/v1/businesses?select=name,registration_source&id=eq.${encodeURIComponent(businessId)}&limit=1`,
    { headers }
  );
  if (!businessResponse.ok) return { status: "failed", error: "Shop details could not be loaded for the welcome email." };
  const businesses = await businessResponse.json();
  const business = businesses?.[0];
  if (!business) return { status: "failed", error: "Shop record was not found for the welcome email." };
  if (business.registration_source === "manual") return { status: "not_applicable_manual_invitation" };
  if (payment.activation_email_sent_at) return { status: "already_sent" };

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("ALSYED_FROM_EMAIL");
  if (!apiKey || !from) return { status: "not_configured" };

  const membershipResponse = await fetch(
    `${supabaseUrl}/rest/v1/business_members?select=user_id&business_id=eq.${encodeURIComponent(businessId)}&role=eq.admin&order=created_at.asc&limit=1`,
    { headers }
  );
  if (!membershipResponse.ok) return { status: "failed", error: "Shop owner account could not be loaded." };
  const memberships = await membershipResponse.json();
  const ownerId = memberships?.[0]?.user_id;
  if (!ownerId) return { status: "failed", error: "Shop owner account was not found." };

  const ownerResponse = await fetch(
    `${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(ownerId)}`,
    { headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` } }
  );
  if (!ownerResponse.ok) return { status: "failed", error: "Shop owner email could not be loaded." };
  const ownerPayload = await ownerResponse.json();
  const owner = ownerPayload?.user || ownerPayload;
  if (!owner?.email) return { status: "failed", error: "Shop owner email is missing." };

  const subscriptionResponse = await fetch(
    `${supabaseUrl}/rest/v1/business_subscriptions?select=plan_code,status,current_period_ends_at&business_id=eq.${encodeURIComponent(businessId)}&limit=1`,
    { headers }
  );
  if (!subscriptionResponse.ok) return { status: "failed", error: "Active subscription details could not be loaded." };
  const subscriptions = await subscriptionResponse.json();
  const subscription = subscriptions?.[0];
  if (!subscription || subscription.status !== "active") {
    return { status: "failed", error: "The shop subscription is not active yet." };
  }

  const ownerName = escapeHtml(owner.user_metadata?.full_name || "Shop Owner");
  const shopName = escapeHtml(business.name || owner.user_metadata?.business_name || "Your Shop");
  const plan = escapeHtml(payment.requested_plan || subscription.plan_code || "active");
  const loginUrl = "https://assyed159-lab.github.io/al-syed-business-suite/";

  const emailResponse = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `al-syed-subscription-activation-${String(payment.id)}`
    },
    body: JSON.stringify({
      from,
      to: [owner.email],
      subject: "Your Al Syed Business Suite subscription is active",
      html: `
        <div style="margin:0;padding:32px 12px;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a">
          <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
            <div style="padding:28px 32px;background:#0f172a;color:#fff">
              <div style="font-size:12px;letter-spacing:2px;font-weight:bold;color:#99f6e4">AL SYED GROUP</div>
              <h1 style="margin:10px 0 0;font-size:25px">Your shop is now active</h1>
            </div>
            <div style="padding:30px 32px">
              <p>Assalam-o-Alaikum ${ownerName},</p>
              <p>Your online payment has been verified and the subscription for <strong>${shopName}</strong> is now active.</p>
              <p><strong>Plan:</strong> ${plan}</p>
              <p>You can view your subscription expiry and shop details in your dashboard.</p>
              <p>Sign in using the email address you registered with and the password you created during registration. No password is included in this email.</p>
              <p style="margin:28px 0"><a href="${loginUrl}" style="display:inline-block;padding:14px 22px;border-radius:9px;background:#0f766e;color:#fff;text-decoration:none;font-weight:bold">Open My Business Suite</a></p>
              <p style="font-size:13px;color:#64748b">Keep your password private. If you did not make this payment, contact Al Syed Group support.</p>
            </div>
            <div style="padding:18px 32px;background:#f8fafc;color:#64748b;font-size:12px">Al Syed Group · Al Syed Business Suite</div>
          </div>
        </div>
      `
    })
  });
  if (!emailResponse.ok) {
    const detail = (await emailResponse.text()).slice(0, 400);
    return { status: "failed", error: detail || "Email provider rejected the welcome email." };
  }

  const markResponse = await fetch(
    `${supabaseUrl}/rest/v1/business_subscription_payments?id=eq.${encodeURIComponent(String(payment.id))}`,
    {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=minimal" },
      body: JSON.stringify({
        activation_email_sent_at: new Date().toISOString(),
        activation_email_error: null
      })
    }
  );
  if (!markResponse.ok) return { status: "sent_untracked", error: "Email was sent but its delivery marker could not be saved." };
  return { status: "sent" };
}

async function recordOnlinePaymentReviewAudit(
  supabaseUrl: string,
  serviceRoleKey: string,
  payment: Record<string, unknown>,
  actorUserId: string,
  decision: string,
  adminNote: string | null,
  verifiedAmount: unknown,
  periodDays: unknown,
  maxDevices: unknown
) {
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json"
  };
  const requestId = String(payment.id);
  const lookup = await fetch(
    `${supabaseUrl}/rest/v1/platform_admin_audit_logs?select=id&request_id=eq.${encodeURIComponent(requestId)}&limit=1`,
    { headers }
  );
  if (!lookup.ok) return "failed";
  const existing = await lookup.json();
  if (existing?.length) return "already_recorded";

  const insert = await fetch(`${supabaseUrl}/rest/v1/platform_admin_audit_logs`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify({
      request_id: requestId,
      actor_user_id: actorUserId,
      action: decision === "approved" ? "online_payment_approved" : "online_payment_rejected",
      target_business_id: payment.business_id,
      details: {
        payment_id: requestId,
        decision,
        requested_plan: payment.requested_plan,
        amount: payment.amount,
        verified_amount: verifiedAmount,
        period_days: periodDays,
        max_devices: maxDevices,
        admin_note: adminNote
      }
    })
  });
  return insert.ok || insert.status === 409 ? "recorded" : "failed";
}

async function recordActivationEmailError(
  supabaseUrl: string,
  serviceRoleKey: string,
  paymentId: string,
  message: string
) {
  try {
    const safeMessage = message.toLowerCase().includes("not configured")
      ? "Email sender is not configured."
      : "Activation email delivery failed. Retry after checking sender configuration.";
    await fetch(
      `${supabaseUrl}/rest/v1/business_subscription_payments?id=eq.${encodeURIComponent(paymentId)}`,
      {
        method: "PATCH",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        },
        body: JSON.stringify({ activation_email_error: safeMessage })
      }
    );
  } catch { /* payment activation must not be rolled back by email tracking */ }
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

  const paymentLookupResponse = await fetch(
    `${supabaseUrl}/rest/v1/business_subscription_payments?select=id,business_id,requested_plan,status,activation_email_sent_at&id=eq.${encodeURIComponent(paymentId)}&limit=1`,
    {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`
      }
    }
  );
  if (!paymentLookupResponse.ok) return json({ error: "Payment request could not be loaded" }, 502, origin);
  const paymentRows = await paymentLookupResponse.json();
  const payment = paymentRows?.[0];
  if (!payment) return json({ error: "Payment request not found" }, 404, origin);

  let result: Record<string, unknown>;
  if (payment.status === "pending") {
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
    let rpcResult: unknown = null;
    try { rpcResult = resultText ? JSON.parse(resultText) : null; } catch { rpcResult = null; }
    if (!reviewResponse.ok) {
      const message = typeof (rpcResult as { message?: unknown })?.message === "string"
        ? (rpcResult as { message: string }).message
        : "Payment review could not be completed";
      return json({ error: message }, reviewResponse.status >= 400 && reviewResponse.status < 500 ? 400 : 502, origin);
    }
    result = rpcResult as Record<string, unknown>;
  } else if (payment.status === decision) {
    const subscriptionResponse = await fetch(
      `${supabaseUrl}/rest/v1/business_subscriptions?select=current_period_starts_at,current_period_ends_at&business_id=eq.${encodeURIComponent(String(payment.business_id))}&limit=1`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`
        }
      }
    );
    const subscriptions = subscriptionResponse.ok ? await subscriptionResponse.json() : [];
    const subscription = subscriptions?.[0] || {};
    result = {
      success: true,
      payment_id: paymentId,
      business_id: payment.business_id,
      status: payment.status,
      period_starts_at: subscription.current_period_starts_at || null,
      period_ends_at: subscription.current_period_ends_at || null,
      replayed: true
    };
  } else {
    return json({ error: "Payment request has already been reviewed with a different decision." }, 409, origin);
  }

  const auditStatus = await recordOnlinePaymentReviewAudit(
    supabaseUrl,
    serviceRoleKey,
    { ...payment, id: paymentId },
    operator.id,
    String(decision),
    adminNote,
    verifiedAmount,
    periodDays,
    maxDevices
  );

  if (decision !== "approved" || result.status !== "approved") {
    return json({ ...result, audit_log_status: auditStatus }, 200, origin);
  }

  try {
    const email = await sendOnlineActivationEmail(
      supabaseUrl,
      serviceRoleKey,
      { ...payment, id: paymentId },
      String(payment.business_id)
    );
    if (["not_configured", "failed", "sent_untracked"].includes(email.status)) {
      await recordActivationEmailError(
        supabaseUrl,
        serviceRoleKey,
        paymentId,
        email.error || "Email sender is not configured yet."
      );
    }
    return json({ ...result, audit_log_status: auditStatus, welcome_email_status: email.status, welcome_email_error: email.error || null }, 200, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Welcome email could not be sent.";
    await recordActivationEmailError(supabaseUrl, serviceRoleKey, paymentId, message);
    return json({ ...result, audit_log_status: auditStatus, welcome_email_status: "failed", welcome_email_error: message }, 200, origin);
  }});
