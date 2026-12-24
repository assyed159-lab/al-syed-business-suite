import { createClient } from "npm:@supabase/supabase-js@2.121.0";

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
    "Cache-Control": "no-store",
  };
}

function json(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

function escapeHtml(value: unknown) {
  const entities: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  };
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character] || character);
}

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function findUserByEmail(adminClient: any, email: string) {
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const users = data?.users || [];
    const match = users.find((user: any) => String(user.email || "").toLowerCase() === email);
    if (match) return match;
    if (users.length < 1000) break;
  }
  return null;
}

async function findMatchingPendingInvite(adminClient: any, email: string, requestId: string) {
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const users = data?.users || [];
    const match = users.find((user: any) =>
      String(user.email || "").toLowerCase() === email &&
      user.user_metadata?.onboarding_type === "manual_shop_owner" &&
      user.user_metadata?.manual_registration_request_id === requestId
    );
    if (match) return match;
    if (users.length < 1000) break;
  }
  return null;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const headers = corsHeaders(origin);
  if (!allowedOrigins.length || !origin || !allowedOrigins.includes(origin)) {
    return json(403, { error: "This application origin is not allowed to use Super Admin tools." }, origin);
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  const anonKey = publishableKeys.default || Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { error: "Super Admin service is not configured." }, origin);
  }

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return json(401, { error: "Sign in required." }, origin);

  const callerClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !callerData.user) return json(401, { error: "Session is invalid or expired." }, origin);
  if (callerData.user.app_metadata?.platform_admin !== true) {
    return json(403, { error: "Trusted Super Admin access required." }, origin);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON request." }, origin);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return json(400, { error: "Request body must be a JSON object." }, origin);
  }
  const body = parsed as Record<string, unknown>;
  const action = cleanText(body.action, 40);

  if (action === "list") {
    const { data, error } = await adminClient.rpc("platform_admin_list_shops", {
      p_actor_user_id: callerData.user.id,
    });
    if (error) return json(400, { error: error.message }, origin);
    return json(200, { shops: Array.isArray(data) ? data : [] }, origin);
  }

  if (action === "manual_register") {
    const requestId = body.request_id;
    const shopName = cleanText(body.shop_name, 120);
    const ownerName = cleanText(body.owner_name, 120);
    const email = cleanText(body.email, 254).toLowerCase();
    const mobile = cleanText(body.mobile, 30);
    const address = cleanText(body.address, 500);
    const planCode = cleanText(body.plan_code, 12);
    const periodDays = Number(body.period_days);
    const paymentMethod = cleanText(body.payment_method, 20).toLowerCase();
    const amountReceived = body.amount_received == null ? 0 : Number(body.amount_received);
    const paymentReference = cleanText(body.payment_reference, 120);
    const notes = cleanText(body.registration_notes, 1000);
    const requestedGroupId = body.existing_group_id == null ? null : body.existing_group_id;

    if (!isUuid(requestId)) return json(400, { error: "A valid registration request ID is required." }, origin);
    if (shopName.length < 2 || ownerName.length < 2) return json(400, { error: "Shop and owner names are required." }, origin);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: "Enter a valid owner email address." }, origin);
    if (mobile.length < 7 || address.length < 3) return json(400, { error: "Mobile number and shop address are required." }, origin);
    if (requestedGroupId != null && !isUuid(requestedGroupId)) {
      return json(400, { error: "Existing owner group ID is invalid." }, origin);
    }

    const isTrial = planCode === "trial";
    if (!["trial", "basic", "pro"].includes(planCode)) {
      return json(400, { error: "Choose a 14-day trial, Basic or Pro subscription plan." }, origin);
    }
    if (isTrial) {
      if (periodDays !== 14 || amountReceived !== 0 || paymentMethod || paymentReference) {
        return json(400, { error: "Free trial is exactly 14 days and does not take a payment." }, origin);
      }
    } else {
      if (!Number.isInteger(periodDays) || periodDays < 1 || periodDays > 3660) {
        return json(400, { error: "Subscription duration must be 1 to 3660 days." }, origin);
      }
      if (!["cash", "jazzcash", "easypaisa", "bank", "other"].includes(paymentMethod)) {
        return json(400, { error: "Choose Cash, JazzCash, Easypaisa, Bank Transfer or Other." }, origin);
      }
      if (!Number.isFinite(amountReceived) || amountReceived <= 0 || amountReceived > 9999999999.99) {
        return json(400, { error: "Enter a valid amount received in PKR." }, origin);
      }
      if (paymentReference.length < 4) return json(400, { error: "Payment reference must contain at least 4 characters." }, origin);
    }

    let ownerUser: any = null;
    let resumedInvite = false;
    let existingOwnerAccount = false;
    let invitationCreated = false;
    let existingGroupId: string | null = null;

    try {
      ownerUser = await findMatchingPendingInvite(adminClient, email, String(requestId));
      if (ownerUser) {
        resumedInvite = true;
      } else {
        ownerUser = await findUserByEmail(adminClient, email);
      }
    } catch (error) {
      return json(502, { error: error instanceof Error ? error.message : "Could not verify the owner account." }, origin);
    }

    if (ownerUser && !resumedInvite) {
      if (!ownerUser.email_confirmed_at) {
        return json(409, {
          error: "This email already has an unfinished account invitation. Complete its password setup before adding another shop.",
        }, origin);
      }
      const { data: ownerGroups, error: groupError } = await adminClient
        .from("business_group_members")
        .select("group_id,role")
        .eq("user_id", ownerUser.id)
        .eq("role", "owner");
      if (groupError) return json(502, { error: "Existing owner groups could not be verified." }, origin);
      const eligibleGroups = Array.isArray(ownerGroups) ? ownerGroups : [];
      if (!eligibleGroups.length) {
        return json(409, {
          error: "This account is not an existing business-group owner. Use a new owner email or resolve its ownership first.",
        }, origin);
      }
      if (requestedGroupId) {
        if (!eligibleGroups.some((group: any) => group.group_id === requestedGroupId)) {
          return json(403, { error: "Selected group does not belong to this owner account." }, origin);
        }
        existingGroupId = requestedGroupId;
      } else if (eligibleGroups.length === 1) {
        existingGroupId = eligibleGroups[0].group_id;
      } else {
        return json(409, {
          error: "This owner belongs to more than one business group. Select the group for the new shop.",
          requires_group_selection: true,
          groups: eligibleGroups.map((group: any) => ({ group_id: group.group_id })),
        }, origin);
      }
      existingOwnerAccount = true;
    } else if (requestedGroupId) {
      return json(400, { error: "An existing owner group can only be selected for an already registered owner account." }, origin);
    }

    if (!ownerUser) {
      const redirectTo = Deno.env.get("MANUAL_SHOP_INVITE_REDIRECT_URL") ||
        "https://assyed159-lab.github.io/al-syed-business-suite/";
      const { data: invitation, error: invitationError } = await adminClient.auth.admin.inviteUserByEmail(
        email,
        {
          redirectTo,
          data: {
            full_name: ownerName,
            business_name: shopName,
            mobile,
            address,
            subscription_plan: planCode,
            subscription_duration_days: periodDays,
            onboarding_type: "manual_shop_owner",
            manual_registration_request_id: requestId,
          },
        },
      );
      ownerUser = invitation?.user || null;
      if (invitationError || !ownerUser) {
        try {
          ownerUser = await findMatchingPendingInvite(adminClient, email, String(requestId));
        } catch (error) {
          return json(502, { error: error instanceof Error ? error.message : "Could not verify a previous invitation." }, origin);
        }
        if (!ownerUser) {
          const message = invitationError?.message || "Owner invitation could not be created.";
          const duplicate = /already|registered|exists|duplicate/i.test(message);
          return json(duplicate ? 409 : 502, {
            error: duplicate
              ? "This email already has an account. Refresh the owner record and select its existing group."
              : message,
          }, origin);
        }
        resumedInvite = true;
      } else {
        invitationCreated = true;
      }
    }

    const { data: registration, error: registrationError } = await adminClient.rpc(
      "platform_admin_register_shop_with_group",
      {
        p_request_id: requestId,
        p_actor_user_id: callerData.user.id,
        p_owner_user_id: ownerUser.id,
        p_shop_name: shopName,
        p_owner_name: ownerName,
        p_email: email,
        p_mobile: mobile,
        p_address: address,
        p_plan_code: planCode,
        p_period_days: periodDays,
        p_payment_method: isTrial ? null : paymentMethod,
        p_amount_received: isTrial ? 0 : amountReceived,
        p_payment_reference: isTrial ? "" : paymentReference,
        p_registration_notes: notes || null,
        p_existing_group_id: existingGroupId,
      },
    );

    if (registrationError || registration?.success !== true) {
      if (invitationCreated && ownerUser?.id) {
        const { error: cleanupError } = await adminClient.auth.admin.deleteUser(ownerUser.id);
        return json(500, {
          error: cleanupError
            ? "Shop provisioning failed and the pending Auth invitation could not be removed. Please reconcile this account before retrying."
            : registrationError?.message || "Shop provisioning failed. The pending invitation was cancelled.",
        }, origin);
      }
      return json(400, { error: registrationError?.message || "Shop provisioning could not be confirmed." }, origin);
    }

    return json(200, {
      ...registration,
      owner_email: email,
      invitation_status: existingOwnerAccount ? "existing_owner_account" : (resumedInvite ? "previous_invitation_reused" : "invitation_sent"),
      password_setup_required: !existingOwnerAccount,
      owner_account_reused: existingOwnerAccount,
    }, origin);
  }

  if (action === "resend_invitation") {
    const requestId = body.request_id;
    const businessId = body.business_id;
    if (!isUuid(requestId) || !isUuid(businessId)) {
      return json(400, { error: "Valid request and shop IDs are required." }, origin);
    }

    const { data: existingAudit, error: auditLookupError } = await adminClient
      .from("platform_admin_audit_logs")
      .select("action,target_business_id,details")
      .eq("request_id", requestId)
      .maybeSingle();
    if (auditLookupError) return json(400, { error: auditLookupError.message }, origin);
    if (existingAudit) {
      if (!["manual_invitation_resent", "manual_password_setup_link_resent"].includes(existingAudit.action) ||
          existingAudit.target_business_id !== businessId) {
        return json(409, { error: "Admin request ID was already used for another action." }, origin);
      }
      return json(200, { ...existingAudit.details, success: true, replayed: true }, origin);
    }

    const { data: business, error: businessError } = await adminClient
      .from("businesses")
      .select("id,name,registration_source")
      .eq("id", businessId)
      .maybeSingle();
    if (businessError || !business || business.registration_source !== "manual") {
      return json(404, { error: "Manual registration record not found." }, origin);
    }

    const { data: membership, error: membershipError } = await adminClient
      .from("business_members")
      .select("user_id")
      .eq("business_id", businessId)
      .eq("role", "admin")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (membershipError || !membership?.user_id) {
      return json(404, { error: "Shop owner account could not be found." }, origin);
    }

    const { data: ownerResponse, error: ownerError } = await adminClient.auth.admin.getUserById(membership.user_id);
    const owner = ownerResponse?.user;
    if (ownerError || !owner?.email) return json(404, { error: "Shop owner Auth account could not be found." }, origin);
    if (owner.user_metadata?.manual_shop_setup_completed === true) {
      return json(409, { error: "Owner has completed password setup. No setup invitation is pending." }, origin);
    }
    if (owner.user_metadata?.onboarding_type !== "manual_shop_owner") {
      return json(409, { error: "This account is not a manual shop owner invitation." }, origin);
    }

    const redirectTo = Deno.env.get("MANUAL_SHOP_INVITE_REDIRECT_URL") ||
      "https://assyed159-lab.github.io/al-syed-business-suite/";
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("ALSYED_FROM_EMAIL");
    if (!resendKey || !from) {
      return json(503, { error: "Secure invitation resend requires RESEND_API_KEY and AL SYED verified sender email secrets." }, origin);
    }

    const linkType = owner.email_confirmed_at ? "recovery" : "invite";
    const linkOptions = {
      redirectTo,
      data: {
        full_name: owner.user_metadata?.full_name,
        business_name: owner.user_metadata?.business_name,
        onboarding_type: "manual_shop_owner",
        manual_registration_request_id: owner.user_metadata?.manual_registration_request_id,
      },
    };
    // Keep the discriminant literal in each call so Supabase's GenerateLinkParams
    // union can type-check both invitation and recovery links correctly.
    const linkResult = linkType === "recovery"
      ? await adminClient.auth.admin.generateLink({
          type: "recovery",
          email: owner.email,
          options: linkOptions,
        })
      : await adminClient.auth.admin.generateLink({
          type: "invite",
          email: owner.email,
          options: linkOptions,
        });
    const { data: linkData, error: linkError } = linkResult;
    if (linkError || !linkData?.properties?.action_link) {
      return json(400, { error: linkError?.message || "Secure setup link could not be generated." }, origin);
    }

    const ownerName = escapeHtml(owner.user_metadata?.full_name || "Shop Owner");
    const shopName = escapeHtml(business.name || "Your Shop");
    const actionLink = escapeHtml(linkData.properties.action_link);
    const actionLabel = linkType === "recovery" ? "Set My Password" : "Accept Invitation & Set Password";
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `al-syed-owner-setup-${businessId}-${requestId}`,
      },
      body: JSON.stringify({
        from,
        to: [owner.email],
        subject: "Your Al Syed Business Suite secure account setup link",
        html: `
          <div style="margin:0;padding:32px 12px;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a">
            <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
              <div style="padding:28px 32px;background:#0f172a;color:#fff">
                <div style="font-size:12px;letter-spacing:2px;font-weight:bold;color:#99f6e4">AL SYED GROUP</div>
                <h1 style="margin:10px 0 0;font-size:25px">Complete your shop account setup</h1>
              </div>
              <div style="padding:30px 32px">
                <p>Assalam-o-Alaikum ${ownerName},</p>
                <p>Your shop <strong>${shopName}</strong> is registered on Al Syed Business Suite.</p>
                <p>Use this secure one-time link to finish setting your personal password.</p>
                <p style="margin:28px 0"><a href="${actionLink}" style="display:inline-block;padding:14px 22px;border-radius:9px;background:#0f766e;color:#fff;text-decoration:none;font-weight:bold">${actionLabel}</a></p>
                <p style="font-size:13px;color:#64748b">Never share this link or your password. If you did not expect this message, ignore it.</p>
              </div>
              <div style="padding:18px 32px;background:#f8fafc;color:#64748b;font-size:12px">Al Syed Group · Al Syed Business Suite</div>
            </div>
          </div>
        `,
      }),
    });
    if (!emailResponse.ok) {
      const detail = (await emailResponse.text()).slice(0, 300);
      return json(502, { error: detail || "Invitation email provider could not send the setup link." }, origin);
    }

    const invitationStatus = linkType === "recovery" ? "password_setup_link_resent" : "resent";
    const auditAction = linkType === "recovery" ? "manual_password_setup_link_resent" : "manual_invitation_resent";
    const details = {
      business_id: businessId,
      shop_name: business.name,
      owner_email: owner.email,
      invitation_status: invitationStatus,
    };
    const { error: auditInsertError } = await adminClient
      .from("platform_admin_audit_logs")
      .insert({
        request_id: requestId,
        actor_user_id: callerData.user.id,
        action: auditAction,
        target_business_id: businessId,
        details,
      });
    if (auditInsertError) return json(500, {
      error: "Invitation was sent, but the audit record could not be saved. Contact platform support.",
    }, origin);
    return json(200, { ...details, success: true, replayed: false }, origin);
  }

  if (action === "manage_shop") {
    const requestId = body.request_id;
    const businessId = body.business_id;
    const operation = cleanText(body.operation, 30);
    if (!isUuid(requestId) || !isUuid(businessId)) {
      return json(400, { error: "Valid request and shop IDs are required." }, origin);
    }
    const planCode = body.plan_code == null ? null : cleanText(body.plan_code, 12);
    const periodDays = body.period_days == null ? null : Number(body.period_days);
    const maxDevices = body.max_devices == null ? null : Number(body.max_devices);
    const amount = body.amount == null ? null : Number(body.amount);
    const paymentMethod = body.payment_method == null ? null : cleanText(body.payment_method, 20);
    const paymentReference = body.payment_reference == null ? null : cleanText(body.payment_reference, 120);
    const note = body.note == null ? null : cleanText(body.note, 500);

    const { data, error } = await adminClient.rpc("platform_admin_manage_shop_subscription", {
      p_request_id: requestId,
      p_actor_user_id: callerData.user.id,
      p_business_id: businessId,
      p_action: operation,
      p_plan_code: planCode,
      p_period_days: periodDays,
      p_max_devices: maxDevices,
      p_amount: amount,
      p_payment_method: paymentMethod,
      p_payment_reference: paymentReference,
      p_note: note,
    });
    if (error) return json(400, { error: error.message }, origin);
    if (!data?.success) return json(502, { error: "Shop management action was not confirmed." }, origin);
    return json(200, data, origin);
  }

  return json(400, { error: "Unsupported Super Admin action." }, origin);
});
