import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { selectBusinessMembershipForBranch } from "./access.js";
import { resolvePaidAiProviderConfig } from "./aiProviderConfig.js";
import { resolvePaidAiProviderConfig } from "./aiProviderConfig.js";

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
    "Vary": "Origin"
  };
}

function json(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" }
  });
}

function cleanContext(input: unknown) {
  const source = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const numericKeys = ["todaySales", "todayProfit", "todayExpenses", "productCount", "customerCount", "orderCount"];
  const safe: Record<string, number | string> = { currency: "PKR" };
  for (const key of numericKeys) {
    const value = Number(source[key]);
    safe[key] = Number.isFinite(value) && value >= 0 ? Math.min(value, 1e12) : 0;
  }
  safe.branchName = String(source.branchName || "").slice(0, 80);
  return safe;
}

async function readJson(response: Response) {
  const raw = await response.text();
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const cors = corsHeaders(origin);
  if (!allowedOrigins.length || !origin || !allowedOrigins.includes(origin)) {
    return json(403, { error: "origin_not_allowed" }, origin);
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, origin);

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  const apiKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  if (!token || !apiKey || !supabaseUrl) return json(401, { error: "unauthorized" }, origin);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json(400, { error: "invalid_json" }, origin); }
  const message = String(body.message || "").trim();
  const branchId = String(body.branch_id || "").trim();
  if (!message || message.length > 1200 || !branchId || branchId.length > 80) {
    return json(400, { error: "invalid_request", message: "Sawal 1,200 characters tak aur active branch zaroori hai." }, origin);
  }

  const authHeaders = { apikey: apiKey, Authorization: `Bearer ${token}`, Accept: "application/json" };
  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: authHeaders });
    if (!userResponse.ok) return json(401, { error: "invalid_session" }, origin);
    const user = await readJson(userResponse);
    if (!user?.id) return json(401, { error: "invalid_session" }, origin);

// Resolve the requested active branch first. RLS limits visible branches to
    // the caller's permitted business scope; the membership check below binds
    // the caller to that branch's business rather than assuming one membership.
    const branchUrl = new URL(`${supabaseUrl}/rest/v1/branches`);
    branchUrl.searchParams.set("select", "id,name,business_id,is_active");
    branchUrl.searchParams.set("id", `eq.${branchId}`);
    branchUrl.searchParams.set("is_active", "eq.true");
    branchUrl.searchParams.set("limit", "1");
    const branchResponse = await fetch(branchUrl, { headers: authHeaders });
    if (!branchResponse.ok) return json(403, { error: "branch_access_denied" }, origin);
    const branches = await readJson(branchResponse);
    if (!Array.isArray(branches) || branches.length !== 1 || !branches[0]?.business_id) {
      return json(403, { error: "active_branch_required" }, origin);
    }

    const businessId = String(branches[0].business_id);
    const membershipUrl = new URL(`${supabaseUrl}/rest/v1/business_members`);
    membershipUrl.searchParams.set("select", "business_id,role");
    membershipUrl.searchParams.set("user_id", `eq.${user.id}`);
    membershipUrl.searchParams.set("business_id", `eq.${businessId}`);
    membershipUrl.searchParams.set("limit", "2");
    const membershipResponse = await fetch(membershipUrl, { headers: authHeaders });
    if (!membershipResponse.ok) return json(403, { error: "membership_unavailable" }, origin);
    const memberships = await readJson(membershipResponse);
    const membership = selectBusinessMembershipForBranch(memberships, businessId);
    if (!membership) return json(403, { error: "business_access_required" }, origin);

    if (membership.role === "staff") {
      const assignmentUrl = new URL(`${supabaseUrl}/rest/v1/branch_memberships`);
      assignmentUrl.searchParams.set("select", "branch_id");
      assignmentUrl.searchParams.set("branch_id", `eq.${branchId}`);
      assignmentUrl.searchParams.set("business_id", `eq.${businessId}`);
      assignmentUrl.searchParams.set("user_id", `eq.${user.id}`);
      assignmentUrl.searchParams.set("is_active", "eq.true");
      assignmentUrl.searchParams.set("limit", "1");
      const assignmentResponse = await fetch(assignmentUrl, { headers: authHeaders });
      const assignments = assignmentResponse.ok ? await readJson(assignmentResponse) : null;
      if (!Array.isArray(assignments) || assignments.length !== 1) return json(403, { error: "active_branch_assignment_required" }, origin);
    }

        const context = cleanContext(body.context);
    context.branchName = String(branches[0].name || "").slice(0, 80);

    // Never incur optional third-party AI usage merely because a secret exists.
    // The owner must explicitly set ENABLE_PAID_AI=true as well as the provider key.
    const paidAi = resolvePaidAiProviderConfig({
      enabled: Deno.env.get("ENABLE_PAID_AI"),
      apiKey: Deno.env.get("OPENAI_API_KEY"),
      model: Deno.env.get("OPENAI_MODEL")
    });
    if (!paidAi) {
      return json(200, {
        mode: "basic",
        reply: "Al Syed Business Suite basic assistant active hai. Aapke selected branch ka context load ho gaya. Basic mode free hai. Advanced paid AI sirf owner ki explicit enablement aur secure provider configuration ke baad chalegi. Main filhal POS, inventory, reports aur software navigation mein basic madad de sakta hoon.",
        context
      }, origin);
    }

    const apiKeyForAi = paidAi.apiKey;
    const model = paidAi.model;
    const aiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKeyForAi}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 550,
        messages: [
          {
            role: "system",
            content: "You are Al Syed Business Suite's business assistant. Reply in the user's language (often Roman Urdu). Use only the supplied branch summary; it is approximate dashboard context, not a complete ledger. Never invent numbers. You are read-only: never claim to create sales, edit stock, approve cash, refund money, send messages, or change settings. For those tasks, direct the user to the relevant module and explain that the user must confirm the action there. Do not ask for passwords, API keys, or private credentials. Keep answers clear and concise."
          },
          {
            role: "user",
            content: `Selected branch summary (PKR): ${JSON.stringify(context)}\n\nUser question: ${message}`
          }
        ]
      })
    });
    const aiBody = await readJson(aiResponse);
    if (!aiResponse.ok) {
      return json(502, { error: "ai_provider_error", message: "AI service abhi jawab nahi de saka. Thori dair baad dobara koshish karein." }, origin);
    }
    const reply = String(aiBody?.choices?.[0]?.message?.content || "").trim();
    if (!reply) return json(502, { error: "empty_ai_response" }, origin);
    return json(200, { mode: "ai", reply }, origin);
  } catch (error) {
    console.error("business-agent request failed", error);
    return json(500, { error: "agent_unavailable", message: "Assistant abhi available nahi. Dobara koshish karein." }, origin);
  }
});
