import { normalizeBranchPermissions } from "./permissionUtils.js";
import { validateCloudTransactionInput } from "./cloudTransactionUtils.js";
import { resolveAuthorizedMembership } from "./membershipUtils.js";
import { fetchAllPages } from "./paginatedFetchUtils.js";
import { isValidCashRegisterClosingDate } from "./cashRegisterDateUtils.js";


/**
 * Al Syed Business Suite
 * Supabase Authentication and Business Access
 */

// Build-time public settings allow a future Supabase project to be selected
// without editing source. Existing GitHub Pages builds retain these defaults.
const SUPABASE_URL =
  import.meta.env?.VITE_SUPABASE_URL || "https://aislofgcolnmkredddab.supabase.co";

const SUPABASE_ANON_KEY =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFpc2xvZmdjb2xubWtyZWRkZGFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0MTU2MTUsImV4cCI6MjExMjk5MTYxNX0.Cl-54jmVkng11lUvhQ6eFkxH3XKK2JkqVmUwtq1fEGo";

const SESSION_KEY = "alsyed_suite_supabase_session";
const LEGACY_SESSION_KEY = "alsyed_suite_session";
const ACTIVE_BUSINESS_KEY = "alsyed_suite_active_business";

function saveSession(session) {
  if (session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

let refreshInFlight = null;

function isExpiredAccessTokenResponse(status, body) {
  if (status !== 401) return false;
  const message = String(
    body?.msg || body?.message || body?.error_description || body?.error || ""
  ).toLowerCase();
  const code = String(body?.code || "").toLowerCase();
  return (
    message.includes("jwt expired") ||
    message.includes("token is expired") ||
    message.includes("access token expired") ||
    code === "jwt_expired"
  );
}

function parseResponseBody(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return { message: raw };
  }
}

async function refreshSessionAccessToken(staleAccessToken) {
  const current = getCurrentSession();
  // Another request/tab may already have refreshed the token.
  if (current?.access_token && current.access_token !== staleAccessToken) {
    return current.access_token;
  }
  if (!current?.refresh_token || !current?.user?.id) {
    saveSession(null);
    window.dispatchEvent(new Event("authSessionExpired"));
    throw new Error("Login session expire ho gayi. Dobara login karein.");
  }

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      let response;
      try {
        response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST",
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Accept: "application/json",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ refresh_token: current.refresh_token })
        });
      } catch {
        throw new Error("Supabase connection nahi ho saka. Internet check karein.");
      }

      const body = parseResponseBody(await response.text());
      if (!response.ok) {
        const code = String(body?.code || body?.error || "").toLowerCase();
        const message = String(body?.msg || body?.message || body?.error_description || "").toLowerCase();
        const refreshRejected = response.status === 400 &&
          (code.includes("invalid_grant") || message.includes("refresh token") ||
           message.includes("invalid grant") || message.includes("session not found"));
        if (refreshRejected) {
          saveSession(null);
          window.dispatchEvent(new Event("authSessionExpired"));
          throw new Error("Login session expire ho gayi. Dobara login karein.");
        }
        throw new Error(body?.msg || body?.message || body?.error_description || `Session refresh failed (${response.status})`);
      }

      if (!body?.access_token || !body?.refresh_token || body?.user?.id !== current.user.id) {
        saveSession(null);
        window.dispatchEvent(new Event("authSessionExpired"));
        throw new Error("Login session verify nahi ho saki. Dobara login karein.");
      }

      const latest = getCurrentSession();
      const updated = {
        ...(latest?.user?.id === current.user.id ? latest : current),
        access_token: body.access_token,
        refresh_token: body.refresh_token,
        expires_at: Date.now() + Number(body.expires_in || 3600) * 1000,
        token_type: body.token_type || "bearer",
        user: { id: body.user.id, email: body.user.email || current.user.email || null },
        email: body.user.email || current.email || null,
        offline: false,
        session_status: "online"
      };
      saveSession(updated);
      return updated.access_token;
    })().finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
}

async function request(path, options = {}, token = null, alreadyRetried = false) {
  const headers = new Headers(options.headers || {});

  headers.set("apikey", SUPABASE_ANON_KEY);
  headers.set("Accept", "application/json");
  headers.set(
    "Authorization",
    `Bearer ${token || SUPABASE_ANON_KEY}`
  );

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response;

  try {
    response = await fetch(`${SUPABASE_URL}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error("Supabase connection nahi ho saka. Internet check karein.");
  }

  const body = parseResponseBody(await response.text());

  if (!response.ok) {
    if (
      !alreadyRetried &&
      token &&
      !path.startsWith("/auth/v1/") &&
      isExpiredAccessTokenResponse(response.status, body)
    ) {
      const refreshedToken = await refreshSessionAccessToken(token);
      return request(path, options, refreshedToken, true);
    }

    throw new Error(
      body?.msg ||
      body?.message ||
      body?.error_description ||
      body?.error ||
      `Supabase error (${response.status})`
    );
  }

  return body;
}

// Read related rows in bounded parent-ID batches and paginate every batch.
async function fetchRowsByForeignIds({ table, foreignKey, ids, businessId, accessToken, filters = [] }) {
  const rows = [];
  const batchSize = 100;
  for (let index = 0; index < ids.length; index += batchSize) {
    const idFilter = ids.slice(index, index + batchSize).map(id => encodeURIComponent(String(id))).join(",");
    const queryFilters = [
      `business_id=eq.${encodeURIComponent(businessId)}`,
      `${foreignKey}=in.(${idFilter})`,
      ...filters
    ];
    const batchRows = await fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/${table}?select=*&${queryFilters.join("&")}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      accessToken
    ));
    rows.push(...batchRows);
  }
  return rows;
}

function getPreferredBusinessId(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(ACTIVE_BUSINESS_KEY) || "null");
    if (saved?.userId === userId && saved?.businessId) return saved.businessId;
  } catch {}
  const session = getCurrentSession();
  return session?.user?.id === userId ? (session.business_id || "") : "";
}

function saveActiveBusinessSelection(userId, businessId) {
  if (!userId || !businessId) return;
  try {
    localStorage.setItem(ACTIVE_BUSINESS_KEY, JSON.stringify({ userId, businessId }));
  } catch {}
}

async function loadMembershipContext(userId, accessToken) {
  const userFilter = encodeURIComponent(userId);
  const [businessRows, groupRows] = await Promise.all([
    request(
      `/rest/v1/business_members?select=business_id,role&user_id=eq.${userFilter}&order=created_at.asc&limit=1000`,
      {},
      accessToken
    ),
    request(
      `/rest/v1/business_group_members?select=group_id,role&user_id=eq.${userFilter}&order=created_at.asc&limit=1000`,
      {},
      accessToken
    )
  ]);

  if (!Array.isArray(businessRows) || !Array.isArray(groupRows)) {
    throw new Error("Business aur Group membership response valid nahi.");
  }
  if (!businessRows.length) {
    throw new Error("Is account ki Business membership nahi mili.");
  }

  const businessIds = [...new Set(businessRows.map(row => row?.business_id).filter(Boolean))];
  if (!businessIds.length) throw new Error("Business membership IDs missing hain.");
  const businesses = await request(
    `/rest/v1/businesses?select=id,name,group_id&id=in.(${businessIds.map(id => encodeURIComponent(id)).join(",")})&limit=1000`,
    {},
    accessToken
  );
  if (!Array.isArray(businesses)) {
    throw new Error("Business details cloud se load nahi ho sakin.");
  }
  return { businessRows, groupRows, businesses };
}

async function getAuthorizedMembership(userId, accessToken, selectedBusinessId = "") {
  const context = await loadMembershipContext(userId, accessToken);
  const { businessRows, groupRows, businesses } = context;
  const preferredBusinessId = selectedBusinessId || getPreferredBusinessId(userId);

  // Branch staff may have no group membership. Validate each selected business
  // against the database's active branch assignment before resolving that context.
  if (groupRows.length === 0 && businessRows.every(row => row?.role === "staff")) {
    const selectedMembership = businessRows.find(row => row.business_id === preferredBusinessId)
      || businessRows[0];
    const business = businesses.find(row => row.id === selectedMembership?.business_id);
    if (!business?.id || !business?.group_id) {
      throw new Error("Staff account ki Business aur Group mapping mukammal nahi.");
    }
    const hasActiveBranch = await request(
      "/rest/v1/rpc/has_active_branch_membership_for_business",
      {
        method: "POST",
        body: JSON.stringify({ p_business_id: business.id })
      },
      accessToken
    );
    if (hasActiveBranch !== true) {
      throw new Error("Is staff account ke liye koi active branch assignment nahi mili.");
    }
    return {
      id: userId,
      role: "staff",
      business_id: business.id,
      business_name: business.name,
      group_id: business.group_id,
      business_role: "staff",
      group_role: null
    };
  }

  return resolveAuthorizedMembership({
    userId,
    ...context,
    selectedBusinessId: preferredBusinessId
  });
}

export async function getAvailableBusinessMemberships() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.user?.id || session.offline) {
    throw new Error("Business list ke liye online login zaroori hai.");
  }
  const { businessRows, groupRows, businesses } = await loadMembershipContext(
    session.user.id,
    session.access_token
  );
  if (groupRows.length === 0 && businessRows.every(row => row?.role === "staff")) {
    const options = await Promise.all(businessRows.map(async membership => {
      const business = businesses.find(row => row.id === membership.business_id);
      if (!business) return null;
      const hasActiveBranch = await request(
        "/rest/v1/rpc/has_active_branch_membership_for_business",
        {
          method: "POST",
          body: JSON.stringify({ p_business_id: business.id })
        },
        session.access_token
      );
      if (hasActiveBranch !== true) return null;
      return {
        business_id: business.id,
        business_name: business.name || "",
        group_id: business.group_id,
        business_role: "staff",
        group_role: null,
        role: "staff"
      };
    }));
    return options.filter(Boolean);
  }
  return listAuthorizedBusinessMemberships({
    userId: session.user.id,
    businessRows,
    groupRows,
    businesses
  });
}

export async function switchActiveBusiness(businessId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.user?.id || session.offline) {
    throw new Error("Business switch karne ke liye online login zaroori hai.");
  }
  const targetId = String(businessId || "");
  if (!targetId) throw new Error("Business select karein.");
  const profile = await getAuthorizedMembership(
    session.user.id,
    session.access_token,
    targetId
  );
  if (profile.business_id !== targetId) {
    throw new Error("Is account ko selected business ka access nahi hai.");
  }
  const nextSession = await establishBusinessDeviceSession({ ...session, ...profile, offline: false, session_status: "online" });
  saveActiveBusinessSelection(session.user.id, targetId);
  localStorage.removeItem("alsyed_suite_selected_branch");
  window.dispatchEvent(new CustomEvent("businessContextChanged", { detail: { businessId: targetId } }));
  return nextSession;
}

async function completeSession(auth) {
  if (!auth?.access_token || !auth?.user?.id) {
    throw new Error("Supabase login session incomplete hai.");
  }

  const profile = await getAuthorizedMembership(
    auth.user.id,
    auth.access_token
  );

  const session = {
    access_token: auth.access_token,
    refresh_token: auth.refresh_token,
    expires_at: Date.now() + Number(auth.expires_in || 3600) * 1000,
    token_type: auth.token_type || "bearer",
    user: {
      id: auth.user.id,
      email: auth.user.email || null
    },
    email: auth.user.email || null,
    platform_admin: auth.user.app_metadata?.platform_admin === true,
    ...profile
  };

  const activatedSession = await establishBusinessDeviceSession(session);
  localStorage.removeItem(LEGACY_SESSION_KEY);
  localStorage.removeItem("alsyed_suite_users");

  return activatedSession;
}

export async function signUpBusinessOwner({ name, businessName, email, password }) {
  const cleanName = String(name || "").trim();
  const cleanBusinessName = String(businessName || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (cleanName.length < 2) throw new Error("Owner name kam az kam 2 characters ka hona chahiye.");
  if (cleanBusinessName.length < 2 || cleanBusinessName.length > 120) throw new Error("Business name 2 se 120 characters ke darmiyan hona chahiye.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error("Email address durust enter karein.");
  if (String(password || "").length < 8) throw new Error("Password kam az kam 8 characters ka hona chahiye.");
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const auth = await request(`/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    body: JSON.stringify({ email: cleanEmail, password, data: {
      full_name: cleanName, business_name: cleanBusinessName,
      group_name: "Al Syed Group", onboarding_type: "business_owner"
    } })
  });
  if (auth?.access_token && auth?.user?.id) {
    return { session: await completeSession(auth), message: "Account aur business setup ho gaya." };
  }
  return { session: null, message: "Account request submit ho gayi. Email confirmation link open karein. Confirmation ke baad first business aur 14-day trial automatically create hoga; phir isi email aur password se login karein." };
}

export async function signInWithEmail(email, password) {
  if (!email?.trim() || !password) {
    throw new Error("Email aur password dono zaroori hain.");
  }

  const auth = await request(
    "/auth/v1/token?grant_type=password",
    {
      method: "POST",
      body: JSON.stringify({
        email: email.trim(),
        password
      })
    }
  );

  try {
    return await completeSession(auth);
  } catch (error) {
    if (auth.access_token) {
      await request(
        "/auth/v1/logout",
        { method: "POST" },
        auth.access_token
      ).catch(() => {});
    }

    throw error;
  }
}

/**
 * Request a Supabase email change.
 * Explicitly sends the live GitHub Pages URL as redirect_to.
 */
export async function requestEmailChange(newEmail) {
  const email = String(newEmail || "").trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Naya email address durust nahi hai.");
  }

  let saved;

  try {
    saved = JSON.parse(
      localStorage.getItem(SESSION_KEY) || "null"
    );
  } catch {
    throw new Error("Login session read nahi ho saki. Dobara login karein.");
  }

  if (!saved?.access_token || !saved?.user?.id) {
    throw new Error("Login session nahi mili. Pehle login karein.");
  }

  if (email === String(saved.user.email || "").toLowerCase()) {
    throw new Error("Ye email pehle se account par maujood hai.");
  }

  const redirectTo =
    `${window.location.origin}${window.location.pathname}`;

  const result = await request(
    `/auth/v1/user?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: "PUT",
      body: JSON.stringify({ email })
    },
    saved.access_token
  );

  return {
    message:
      "Email change request bhej di gayi hai. Naye email par confirmation link check karein.",
    user: result
  };
}

function isNetworkError(error) {
  const message = String(error?.message || error || "").toLowerCase();
  return (
    message.includes("connection nahi ho saka") ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("internet check")
  );
}

export async function restoreSession() {
  let saved;

  try {
    saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    saveSession(null);
    return null;
  }

  if (
    !saved?.access_token ||
    !saved?.refresh_token ||
    !saved?.user?.id ||
    !saved?.business_id
  ) {
    return null;
  }

  // Offline access is limited to the previously cached workspace.
  // Server-side RLS remains responsible for authorizing every cloud request.
  const offlineSession = {
    ...saved,
    offline: true,
    session_status: "offline_cached"
  };

  let auth;

  try {
    auth = await request(
      "/auth/v1/user",
      { method: "GET" },
      saved.access_token
    );
  } catch (error) {
    if (isNetworkError(error)) {
      return offlineSession;
    }

    try {
      const refreshed = await request(
        "/auth/v1/token?grant_type=refresh_token",
        {
          method: "POST",
          body: JSON.stringify({
            refresh_token: saved.refresh_token
          })
        }
      );

      if (!refreshed?.user?.id || refreshed.user.id !== saved.user.id) {
        throw new Error("Session user mismatch.");
      }

      const next = await completeSession(refreshed);
      return { ...next, offline: false, session_status: "online" };
    } catch (refreshError) {
      // A temporary network outage must never erase a valid cached session.
      if (isNetworkError(refreshError)) {
        return offlineSession;
      }

      saveSession(null);
      return null;
    }
  }

  if (auth?.id !== saved.user.id) {
    saveSession(null);
    return null;
  }

  try {
    const profile = await getAuthorizedMembership(
      auth.id,
      saved.access_token
    );

    const restored = {
      ...saved,
      ...profile,
      user: {
        id: auth.id,
        email: auth.email || null
      },
      email: auth.email || null,
      platform_admin: auth.app_metadata?.platform_admin === true,
      offline: false,
      session_status: "online"
    };

    return await establishBusinessDeviceSession(restored);
  } catch (error) {
    if (isNetworkError(error)) {
      return offlineSession;
    }

    saveSession(null);
    return null;
  }
}

export async function signOut() {
  let saved;

  try {
    saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    saved = null;
  }

  saveSession(null);
  localStorage.removeItem(LEGACY_SESSION_KEY);

  if (saved?.access_token) {
    try {
      await request(
        "/auth/v1/logout",
        { method: "POST" },
        saved.access_token
      );
    } catch (error) {
      console.warn("Supabase sign-out request failed.", error);
    }
  }
}

function getCurrentSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function mapCloudBusinessSettings(row) {
  if (!row) return null;
  return {
    businessName: row.business_name || "",
    phone: row.phone ?? null,
    address: row.address ?? null,
    currency: row.currency || null,
    dateFormat: row.date_format || null,
    invoiceFooter: row.invoice_footer ?? null,
    receiptMessage: row.receipt_message ?? null
  };
}

export async function getCloudBusinessSettings() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Business settings cloud se load karne ke liye online login zaroori hai.");
  }

  const rows = await request(
    `/rest/v1/business_settings?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&limit=1`,
    {},
    session.access_token
  );
  if (!Array.isArray(rows)) {
    throw new Error("Business settings ka cloud response durust nahi.");
  }
  if (rows[0]) return mapCloudBusinessSettings(rows[0]);

  const businessRows = await request(
    `/rest/v1/businesses?select=name&id=eq.${encodeURIComponent(session.business_id)}&limit=1`,
    {},
    session.access_token
  );
  return {
    businessName: Array.isArray(businessRows) ? (businessRows[0]?.name || "") : "",
    phone: null,
    address: null,
    currency: null,
    dateFormat: null,
    invoiceFooter: null,
    receiptMessage: null
  };
}

export async function saveCloudBusinessSettings(settings) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Business settings save karne ke liye online login zaroori hai.");
  }
  if (!["admin", "owner"].includes(String(session.business_role || "").toLowerCase())) {
    throw new Error("Business settings sirf business admin update kar sakta hai.");
  }

  const businessName = String(settings?.businessName || "").trim();
  const phone = String(settings?.phone || "").trim();
  const address = String(settings?.address || "").trim();
  const currency = String(settings?.currency || "PKR").trim().toUpperCase();
  const dateFormat = String(settings?.dateFormat || "DD/MM/YYYY").trim();
  const invoiceFooter = String(settings?.invoiceFooter || "").trim();
  const receiptMessage = String(settings?.receiptMessage || "").trim();

  if (!businessName || businessName.length > 150) {
    throw new Error("Business name 1 se 150 characters ka hona chahiye.");
  }
  if (phone.length > 50 || address.length > 1000 || invoiceFooter.length > 1000 || receiptMessage.length > 1000) {
    throw new Error("Phone, address ya invoice message ki length limit se zyada hai.");
  }
  if (!["PKR", "USD", "AED", "SAR", "GBP"].includes(currency)) {
    throw new Error("Selected currency supported nahi hai.");
  }
  if (!["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"].includes(dateFormat)) {
    throw new Error("Selected date format supported nahi hai.");
  }

  const rows = await request(
    "/rest/v1/business_settings?on_conflict=business_id",
    {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        business_id: session.business_id,
        business_name: businessName,
        phone,
        address,
        currency,
        date_format: dateFormat,
        invoice_footer: invoiceFooter,
        receipt_message: receiptMessage,
        updated_at: new Date().toISOString()
      })
    },
    session.access_token
  );
  if (!Array.isArray(rows) || !rows[0]?.business_id) {
    throw new Error("Business settings cloud database mein confirm nahi ho sakin.");
  }
  return mapCloudBusinessSettings(rows[0]);
}

const CLOUD_BACKUP_TABLES = [
  { table: "businesses", scope: "business", filter: "id", order: "id.asc" },
  { table: "business_members", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "branch_memberships", scope: "business", filter: "business_id", order: "branch_id.asc,user_id.asc" },
  { table: "branches", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "business_settings", scope: "business", filter: "business_id", order: "business_id.asc" },
  { table: "cash_ledger_entries", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "cash_register_closings", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "cash_register_transactions", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "customer_store_credit_transactions", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "customer_store_credits", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "customers", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "expenses", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "product_categories", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "products", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "purchase_items", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "purchases", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "sale_items", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "sale_payments", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "sales", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "sales_exchange_items", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "sales_exchanges", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "sales_return_items", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "sales_returns", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "stock_movements", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "stock_transfers", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "supplier_payment_allocations", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "supplier_payment_events", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "supplier_payments", scope: "business", filter: "business_id", order: "id.asc", rpc: "export_legacy_supplier_payments_for_backup" },
  { table: "suppliers", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "voucher_redemptions", scope: "business", filter: "business_id", order: "id.asc" },
  { table: "vouchers", scope: "business", filter: "business_id", order: "id.asc" }
];

export async function getCloudBusinessBackup() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Cloud backup ke liye online Supabase login zaroori hai.");
  }
  requireBusinessAdminSession(session, "Cloud backup");

  const data = {};
  let totalRecords = 0;
  const pageSize = 500;
  const maxPagesPerTable = 100;
  const maxTotalRecords = 100000;

  for (const config of CLOUD_BACKUP_TABLES) {
    const filterValue = session.business_id;
    const rows = [];
    for (let page = 0; page <= maxPagesPerTable; page += 1) {
      const offset = page * pageSize;
      const requestLimit = page === maxPagesPerTable ? 1 : pageSize;
      const path = config.rpc
        ? `/rest/v1/rpc/${config.rpc}`
        : `/rest/v1/${config.table}?select=*&${config.filter}=eq.${encodeURIComponent(filterValue)}&order=${config.order}&limit=${requestLimit}&offset=${offset}`;
      const options = config.rpc
        ? {
            method: "POST",
            body: JSON.stringify({
              p_business_id: filterValue,
              p_limit: requestLimit,
              p_offset: offset
            })
          }
        : {};
      const result = await request(path, options, session.access_token);
      if (!Array.isArray(result)) {
        throw new Error(`Cloud backup table ${config.table} se valid records nahi mile.`);
      }
      if (page === maxPagesPerTable) {
        if (result.length > 0) {
          throw new Error(`Cloud backup table ${config.table} 50,000 records se bari hai; export safely complete nahi ho saka.`);
        }
        break;
      }
      rows.push(...result);
      totalRecords += result.length;
      if (totalRecords > maxTotalRecords) {
        throw new Error("Cloud backup mein 100,000 se zyada records hain. Isay chhote business exports mein divide karna hoga.");
      }
      if (result.length < pageSize) break;
    }
    data[config.table] = rows;
  }

  return {
    business: {
      id: session.business_id,
      name: session.business_name || "Al Syed Business",
      groupId: session.group_id || null
    },
    data,
    exportedAt: new Date().toISOString(),
    totalRecords
  };
}

export async function getCashRegisterTransactions(branchId = "") {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/cash_register_transactions?select=*&business_id=eq.${encodeURIComponent(session.business_id)}${branchId ? `&branch_id=eq.${encodeURIComponent(branchId)}` : ""}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.reverse();
}

export async function createCashRegisterRequest({ transactionType, amount, reason, notes, branchId }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !session?.user?.id || session.offline) {
    throw new Error("Online login aur business access zaroori hai.");
  }

  const value = Number(amount);
  const cleanReason = String(reason || "").trim();
  const cleanNotes = String(notes || "").trim();
  if (!["cash_in", "cash_out"].includes(transactionType) || !Number.isFinite(value) || value <= 0) {
    throw new Error("Cash type aur valid amount enter karein.");
  }
  if (!cleanReason) throw new Error("Cash movement ki wajah zaroor likhein.");
  if (value > 999999999999 || cleanReason.length > 200 || cleanNotes.length > 1000) {
    throw new Error("Amount, reason ya notes allowed limit se zyada hain.");
  }
  if (!branchId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(branchId))) {
    throw new Error("Cash request ke liye valid branch select karein.");
  }

  const result = await request(
    "/rest/v1/rpc/create_cash_register_request",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: branchId,
        p_transaction_type: transactionType,
        p_amount: Math.round(value * 100) / 100,
        p_reason: cleanReason,
        p_notes: cleanNotes || null
      })
    },
    session.access_token
  );
  if (!result?.success || !result.request_id) {
    throw new Error("Cash request save confirm nahi ho saki.");
  }
  return result;
}

export async function reviewCashRegisterRequest(id, status, reviewNote = "") {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !session?.user?.id || session.offline) {
    throw new Error("Online login aur business access zaroori hai.");
  }
  const cleanReviewNote = String(reviewNote || "").trim();
  if (!["approved", "rejected"].includes(status)) {
    throw new Error("Review status durust nahi.");
  }
  if (cleanReviewNote.length > 1000) {
    throw new Error("Admin review note 1000 characters se zyada nahi ho sakta.");
  }

  const result = await request(
    "/rest/v1/rpc/review_cash_register_request",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_request_id: id,
        p_status: status,
        p_review_note: cleanReviewNote || null
      })
    },
    session.access_token
  );
  if (!result?.success || result.request_id !== id || result.status !== status) {
    throw new Error("Cash request review confirm nahi ho saki.");
  }
  return result;
}

export async function getBusinessBranches() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  return request(
    `/rest/v1/branches?select=id,business_id,name,code,is_default,is_active,created_at&business_id=eq.${encodeURIComponent(session.business_id)}&order=is_default.desc,name.asc`,
    {},
    session.access_token
  );
}

export async function getCurrentBranchPermissions(branchId) {
  const session = getCurrentSession();
  const cleanBranchId = String(branchId || "").trim();
  if (!session?.access_token || !session?.business_id || !cleanBranchId || session.offline) {
    return {};
  }
  const result = await request(
    "/rest/v1/rpc/get_current_branch_permissions",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: cleanBranchId
      })
    },
    session.access_token
  );
  return result && typeof result === "object" && !Array.isArray(result) ? result : {};
}

export async function createBusinessBranch({ name, code }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  const branchName = String(name || "").trim();
  const branchCode = String(code || "").trim().toUpperCase();

  if (!branchName) throw new Error("Branch ka naam zaroori hai.");
  if (branchName.length > 80 || branchCode.length > 20) {
    throw new Error("Branch name ya code bohat lamba hai.");
  }

  const rows = await request(
    "/rest/v1/branches",
    {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        business_id: session.business_id,
        name: branchName,
        code: branchCode || null,
        is_default: false,
        is_active: true
      })
    },
    session.access_token
  );

  return rows?.[0] || null;
}

export async function updateBusinessBranch(branchId, { name, code }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  const branchName = String(name || "").trim();
  const branchCode = String(code || "").trim().toUpperCase();
  if (!branchName) throw new Error("Branch ka naam zaroori hai.");
  if (branchName.length > 80 || branchCode.length > 20) {
    throw new Error("Branch name ya code bohat lamba hai.");
  }

  const rows = await request(
    `/rest/v1/branches?id=eq.${encodeURIComponent(branchId)}&business_id=eq.${encodeURIComponent(session.business_id)}&is_default=eq.false`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        name: branchName,
        code: branchCode || null,
        updated_at: new Date().toISOString()
      })
    },
    session.access_token
  );

  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Branch update nahi hui. Default branch ka naam yahan se change nahi hota.");
  }
  return rows[0];
}

export async function setBusinessBranchActive(branchId, isActive) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  const rows = await request(
    `/rest/v1/branches?id=eq.${encodeURIComponent(branchId)}&business_id=eq.${encodeURIComponent(session.business_id)}&is_default=eq.false`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ is_active: Boolean(isActive), updated_at: new Date().toISOString() })
    },
    session.access_token
  );

  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Branch update nahi hui. Default branch ko deactivate nahi kar sakte.");
  }
  return rows[0];
}

/**
 * Secure branch assignment APIs. These records are protected by branch_memberships
 * RLS; only a signed-in business admin can create, edit, or remove assignments.
 * userId must already belong to Supabase Auth (staff invitation is a separate flow).
 */
export async function getBranchMemberships(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }
  if (!branchId) throw new Error("Branch select karein.");

  return request(
    `/rest/v1/branch_memberships?select=business_id,branch_id,user_id,role,permissions,is_active,created_at,updated_at&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc`,
    {},
    session.access_token
  );
}

export async function saveBranchMembership({ branchId, userId, role = "staff", permissions = {}, isActive = true }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }
  if (!branchId || !userId) throw new Error("Branch aur existing Auth user ID zaroori hain.");
  if (!["admin", "manager", "staff"].includes(role)) {
    throw new Error("Staff role durust nahi.");
  }
  if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
    throw new Error("Permissions object durust nahi.");
  }
  const normalizedPermissions = normalizeBranchPermissions(permissions);

  const rows = await request(
    "/rest/v1/branch_memberships?on_conflict=branch_id,user_id",
    {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        business_id: session.business_id,
        branch_id: branchId,
        user_id: userId,
        role,
        permissions: normalizedPermissions,
        is_active: Boolean(isActive),
        updated_at: new Date().toISOString()
      })
    },
    session.access_token
  );
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Branch staff assignment save nahi hui.");
  }
  return rows[0];
}

export async function inviteBranchStaff({ email, branchId, role = "staff", permissions = {} }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Staff invitation ke liye online admin session aur branch zaroori hai.");
  }
  if (session.role !== "admin") {
    throw new Error("Sirf business admin staff invitation bhej sakta hai.");
  }
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Staff email address durust enter karein.");
  }
  if (!branchId) throw new Error("Branch select karein.");
  if (!["staff", "manager", "admin"].includes(role)) throw new Error("Staff role durust nahi.");
  const normalizedPermissions = normalizeBranchPermissions(permissions);

  const result = await request("/functions/v1/invite-branch-staff", {
    method: "POST",
    body: JSON.stringify({
      email: normalizedEmail,
      businessId: session.business_id,
      branchId,
      role,
      permissions: normalizedPermissions
    })
  }, session.access_token);
  if (result?.invited !== true || !result?.userId) {
    throw new Error("Staff invitation server se confirm nahi hui.");
  }
  return result;
}

export async function removeBranchMembership(branchId, userId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }
  if (!branchId || !userId) throw new Error("Branch aur user ID zaroori hain.");

  await request(
    `/rest/v1/branch_memberships?business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&user_id=eq.${encodeURIComponent(userId)}`,
    { method: "DELETE" },
    session.access_token
  );
  return true;
}

/**
 * Cloud transaction RPC client.
 *
 * These calls are intentionally separate from the current local POS/Purchase
 * screens until the matching SQL RPC migrations are verified and deployed.
 * The database, not this browser client, must calculate totals and authorize
 * every product, customer, supplier, voucher, and stock change.
 */
async function callCloudTransactionRpc(functionName, { businessId, idempotencyKey, payload }) {
  const session = getCurrentSession();
  validateCloudTransactionInput({ businessId, idempotencyKey, payload, session });

  const result = await request(
    `/rest/v1/rpc/${functionName}`,
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: businessId,
        p_idempotency_key: idempotencyKey,
        p_payload: payload
      })
    },
    session.access_token
  );

  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error("Database ne valid transaction confirmation return nahi ki.");
  }
  return result;
}

/**
 * Requires public.commit_pos_sale(uuid, uuid, jsonb) to be deployed.
 * Keep the same idempotencyKey when retrying the same intended checkout.
 */
export async function commitPosSale({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_pos_sale", {
    businessId, idempotencyKey, payload
  });
}

/**
 * Requires public.commit_offline_pos_sale(uuid, uuid, jsonb) to be deployed.
 * Each item must include its cached expected_unit_price. This adapter is
 * intentionally not called by the POS until the reviewed database migration
 * and the complete outbox recovery workflow are deployed.
 */
export async function commitOfflinePosSale({ businessId, idempotencyKey, payload }) {
  if (!payload || !Array.isArray(payload.items) || payload.items.length === 0 ||
      payload.items.some(item =>
        !item || !Number.isFinite(Number(item.expected_unit_price)) ||
        Number(item.expected_unit_price) < 0 ||
        Number(Number(item.expected_unit_price).toFixed(2)) !== Number(item.expected_unit_price)
      )) {
    throw new Error("Offline POS replay requires a valid expected price for every item.");
  }
  if (payload.voucher_code) {
    throw new Error("Offline voucher redemption is not supported.");
  }
  return callCloudTransactionRpc("commit_offline_pos_sale", {
    businessId, idempotencyKey, payload
  });
}

/**
 * Requires public.commit_purchase(uuid, uuid, jsonb) to be deployed.
 * Keep the same idempotencyKey when retrying the same intended purchase.
 */
export async function commitPurchase({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_purchase", {
    businessId, idempotencyKey, payload
  });
}


/**
 * Read-only cloud workspace loaders.
 * These do not write to browser storage or mutate business records.
 */
export async function getCloudBranchProducts(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  if (session.offline) {
    throw new Error("Offline session mein cloud inventory load nahi ho sakti.");
  }

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/products?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&is_active=eq.true&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));

  return rows.map(product => ({
    ...product,
    purchase: Number(product.purchase_price || 0),
    sale: Number(product.sale_price || 0),
    quantity: Number(product.quantity || 0),
    code: product.code || "",
    barcode: product.barcode || "",
    sku: product.sku || "",
    cloud_id: product.id,
    id: product.id
  })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

function requireBusinessAdminSession(session, action = "Stock transfers") {
  const role = String(session?.business_role || session?.role || "").toLowerCase();
  if (!["admin", "owner"].includes(role)) {
    throw new Error(`${action} sirf business admin kar sakta hai.`);
  }
}

export async function getCloudStockTransfers() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Cloud stock transfer history ke liye online admin login zaroori hai.");
  }
  requireBusinessAdminSession(session);

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/stock_transfers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.reverse();
  return rows.map(row => ({
    id: row.id,
    sourceBranchId: row.source_branch_id,
    destinationBranchId: row.destination_branch_id,
    sourceProductId: row.source_product_id,
    destinationProductId: row.destination_product_id,
    productName: row.product_name,
    productCode: row.product_code,
    quantity: Number(row.quantity),
    sourcePreviousQuantity: Number(row.source_previous_quantity),
    sourceNewQuantity: Number(row.source_new_quantity),
    destinationPreviousQuantity: Number(row.destination_previous_quantity),
    destinationNewQuantity: Number(row.destination_new_quantity),
    note: row.note || "",
    createdAt: row.created_at
  }));
}

export async function commitCloudStockTransfer({
  sourceBranchId,
  destinationBranchId,
  productId,
  quantity,
  note = "",
  idempotencyKey
}) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !session?.user?.id || session.offline) {
    throw new Error("Stock transfer ke liye online Supabase login zaroori hai.");
  }
  requireBusinessAdminSession(session);

  const amount = Number(quantity);
  const cleanNote = String(note || "").trim();
  if (!sourceBranchId || !destinationBranchId || sourceBranchId === destinationBranchId || !productId) {
    throw new Error("Source branch, destination branch aur product select karein.");
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999 || Number(amount.toFixed(3)) !== amount) {
    throw new Error("Transfer quantity positive honi chahiye aur maximum 3 decimal places allowed hain.");
  }
  if (cleanNote.length > 500) throw new Error("Transfer note 500 characters se zyada nahi ho sakta.");
  if (!idempotencyKey || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    throw new Error("Secure transfer request key generate nahi hui. Dobara try karein.");
  }

  const result = await request("/rest/v1/rpc/commit_stock_transfer", {
    method: "POST",
    body: JSON.stringify({
      p_business_id: session.business_id,
      p_source_branch_id: sourceBranchId,
      p_destination_branch_id: destinationBranchId,
      p_source_product_id: productId,
      p_quantity: amount,
      p_note: cleanNote || null,
      p_idempotency_key: idempotencyKey
    })
  }, session.access_token);

  if (!result?.success || !result?.transfer_id) {
    throw new Error("Cloud database ne stock transfer confirm nahi kiya.");
  }
  return result;
}

export async function getCloudBranchCustomers(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  if (session.offline) {
    throw new Error("Offline session mein cloud customers load nahi ho sakte.");
  }

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/customers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));

  return rows.map(customer => ({
    ...customer,
    cloud_id: customer.id,
    id: customer.id,
    membership: customer.membership || "Basic"
  })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}



export function getCloudSessionContext() {
  const session = getCurrentSession();
  return {
    businessId: session?.business_id || "",
    online: Boolean(session?.access_token && session?.business_id && session?.user?.id && session.offline !== true),
    userId: session?.user?.id || ""
  };
}

export function createCloudIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  throw new Error("Secure checkout key generate nahi ho saki. Updated browser use karein.");
}

export async function getCloudBranchVouchers(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/vouchers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.map(voucher => ({
    ...voucher,
    type: voucher.discount_type,
    value: Number(voucher.discount_value),
    minPurchase: Number(voucher.min_purchase || 0),
    maxUses: voucher.max_uses,
    usedCount: Number(voucher.used_count || 0),
    expiresOn: voucher.expires_on,
    active: voucher.is_active
  })).sort((a, b) => String(a.code || "").localeCompare(String(b.code || "")));
}


export async function saveCloudVoucher({ branchId, id, code, type, value, minPurchase, maxUses, expiresOn, active }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline || !branchId) {
    throw new Error("Online admin login aur branch select karna zaroori hai.");
  }
  const cleanCode = String(code || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9_-]{3,24}$/.test(cleanCode)) throw new Error("Voucher code 3–24 valid characters ka hona chahiye.");
  const numericValue = Number(value);
  const minimum = Number(minPurchase || 0);
  const maximum = maxUses === "" || maxUses == null ? null : Number(maxUses);
  if (!["percent", "fixed"].includes(type) || !Number.isFinite(numericValue) || numericValue <= 0 || (type === "percent" && numericValue > 100)) {
    throw new Error("Voucher discount type/value valid nahi.");
  }
  if (!Number.isFinite(minimum) || minimum < 0 || (maximum !== null && (!Number.isInteger(maximum) || maximum < 1))) {
    throw new Error("Minimum purchase ya maximum uses valid nahi.");
  }
  const body = {
    business_id: session.business_id,
    branch_id: branchId,
    code: cleanCode,
    discount_type: type,
    discount_value: numericValue,
    min_purchase: minimum,
    max_uses: maximum,
    expires_on: expiresOn || null,
    is_active: Boolean(active),
    updated_at: new Date().toISOString()
  };
  const path = id
    ? `/rest/v1/vouchers?id=eq.${encodeURIComponent(id)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`
    : "/rest/v1/vouchers";
  const rows = await request(path, {
    method: id ? "PATCH" : "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(body)
  }, session.access_token);
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error("Voucher cloud mein save nahi hua.");
  return rows[0];
}

export async function deleteCloudVoucher({ branchId, id }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline || !branchId || !id) {
    throw new Error("Online admin login, branch aur voucher select karna zaroori hai.");
  }
  const rows = await request(
    `/rest/v1/vouchers?id=eq.${encodeURIComponent(id)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`,
    { method: "DELETE", headers: { Prefer: "return=representation" } },
    session.access_token
  );
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error("Voucher delete nahi hua.");
  return true;
}

export async function getCloudBranchSales(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/sales?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.sort((a, b) =>
    String(b.sale_date || "").localeCompare(String(a.sale_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  const saleIds = rows.map(sale => sale.id);
  const [saleItemRows, paymentRows, creditTransactionRows] = saleIds.length
    ? await Promise.all([
        fetchRowsByForeignIds({ table: "sale_items", foreignKey: "sale_id", ids: saleIds, businessId: session.business_id, accessToken: session.access_token }),
        fetchRowsByForeignIds({ table: "sale_payments", foreignKey: "sale_id", ids: saleIds, businessId: session.business_id, accessToken: session.access_token, filters: ["entry_type=eq.receipt"] }),
        fetchRowsByForeignIds({ table: "customer_store_credit_transactions", foreignKey: "sale_id", ids: saleIds, businessId: session.business_id, accessToken: session.access_token, filters: ["transaction_type=eq.redeem"] })
      ])
    : [[], [], []];
  const saleItemsBySale = new Map();
  for (const item of saleItemRows) {
    const list = saleItemsBySale.get(String(item.sale_id)) || [];
    list.push(item);
    saleItemsBySale.set(String(item.sale_id), list);
  }
  const paymentsBySale = new Map();
  const storeCreditBySale = new Map();
  for (const transaction of Array.isArray(creditTransactionRows) ? creditTransactionRows : []) {
    const list = storeCreditBySale.get(String(transaction.sale_id)) || [];
    list.push({
      id: transaction.id,
      creditId: transaction.credit_id,
      amount: Number(transaction.amount || 0),
      date: transaction.created_at,
      note: transaction.note || "",
      balanceAfter: Number(transaction.balance_after || 0)
    });
    storeCreditBySale.set(String(transaction.sale_id), list);
  }
  for (const payment of Array.isArray(paymentRows) ? paymentRows : []) {
    const list = paymentsBySale.get(String(payment.sale_id)) || [];
    list.push({
      id: payment.id,
      amount: Number(payment.amount || 0),
      method: payment.payment_method || "cash",
      date: payment.created_at,
      reference: payment.reference || ""
    });
    paymentsBySale.set(String(payment.sale_id), list);
  }
  return (Array.isArray(rows) ? rows : []).map(sale => ({
    ...sale,
    id: sale.invoice_number,
    cloudSaleId: sale.id,
    paymentHistory: paymentsBySale.get(String(sale.id)) || [],
    storeCreditHistory: storeCreditBySale.get(String(sale.id)) || [],
    storeCreditApplied: (storeCreditBySale.get(String(sale.id)) || []).reduce((sum, entry) => sum + entry.amount, 0),
    customer: sale.customer_name || "",
    customerId: sale.customer_id,
    customerPhone: sale.customer_phone || "",
    customerAddress: sale.customer_address || "",
    customerMembership: "",
    date: sale.sale_date,
    createdAt: sale.sale_date,
    paymentMethod: sale.payment_method || "cash",
    change: Number(sale.change_amount || 0),
    manualDiscount: Number(sale.manual_discount || 0),
    voucherDiscount: Number(sale.voucher_discount || 0),
    voucherCode: sale.voucher_code || "",
    loyaltyPointsEarned: Number(sale.loyalty_points_earned || 0),
    items: (saleItemsBySale.get(String(sale.id)) || []).map(item => ({
      cloudSaleItemId: item.id,
      returnedQuantity: Number(item.returned_quantity || 0),
      name: item.product_name,
      productId: item.product_id,
      code: item.product_code || "",
      price: Number(item.unit_price || 0),
      purchasePrice: Number(item.purchase_price || 0),
      quantity: Number(item.quantity || 0),
      discount: Number(item.discount || 0),
      total: Number(item.line_total || 0),
      cost: Number(item.line_cost || 0),
      profit: Number(item.line_profit || 0)
    }))
  }));
}


export async function getCloudBranchSalesReturns(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/sales_returns?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.reverse();
  const returnItemRows = await fetchRowsByForeignIds({
    table: "sales_return_items", foreignKey: "return_id", ids: rows.map(row => row.id),
    businessId: session.business_id, accessToken: session.access_token
  });
  const returnItemsByReturn = new Map();
  for (const item of returnItemRows) {
    const list = returnItemsByReturn.get(String(item.return_id)) || [];
    list.push(item);
    returnItemsByReturn.set(String(item.return_id), list);
  }
  return rows.map(row => ({
    id: row.id,
    cloudReturnId: row.id,
    saleId: row.invoice_number,
    cloudSaleId: row.sale_id,
    customer: row.customer_name || "Walk-in Customer",
    customerId: row.customer_id,
    amount: Number(row.amount || 0),
    appliedToDue: Number(row.applied_to_due || 0),
    refundAmount: Number(row.refund_amount || 0),
    refundMethod: row.refund_method || "",
    refundStatus: row.refund_status,
    reason: row.reason,
    restocked: row.restocked,
    date: row.created_at,
    createdAt: row.created_at,
    items: (returnItemsByReturn.get(String(row.id)) || []).map(item => ({
      saleItemId: item.sale_item_id,
      productId: item.product_id,
      name: item.product_name,
      code: item.product_code || "",
      quantity: Number(item.quantity || 0),
      amount: Number(item.amount || 0),
      cost: Number(item.cost || 0),
      restock: item.restocked
    }))
  }));
}

export async function commitSalesReturn({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_sales_return", { businessId, idempotencyKey, payload });
}

export async function confirmSalesReturnRefund({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("confirm_sales_return_refund", { businessId, idempotencyKey, payload });
}

export async function getCloudBranchSalesExchanges(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/sales_exchanges?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.reverse();
  const exchangeItemRows = await fetchRowsByForeignIds({
    table: "sales_exchange_items", foreignKey: "exchange_id", ids: rows.map(row => row.id),
    businessId: session.business_id, accessToken: session.access_token
  });
  const exchangeItemsByExchange = new Map();
  for (const item of exchangeItemRows) {
    const list = exchangeItemsByExchange.get(String(item.exchange_id)) || [];
    list.push(item);
    exchangeItemsByExchange.set(String(item.exchange_id), list);
  }
  return rows.map(row => ({
    id: row.id,
    exchangeNumber: "EXC-" + String(row.idempotency_key || row.id).replace(/-/g, "").slice(0, 12).toUpperCase(),
    saleId: row.invoice_number,
    cloudSaleId: row.sale_id,
    customer: row.customer_name || "Walk-in Customer",
    customerId: row.customer_id,
    returnValue: Number(row.return_value || 0),
    replacementValue: Number(row.replacement_value || 0),
    paymentReceived: Number(row.payment_received || 0),
    paymentMethod: row.payment_method || "",
    customerCredit: Number(row.customer_credit || 0),
    oldDue: Number(row.old_due || 0),
    newDue: Number(row.new_due || 0),
    reason: row.reason || "Exchange",
    date: row.created_at,
    items: (exchangeItemsByExchange.get(String(row.id)) || []).map(item => ({
      type: item.item_type,
      name: item.product_name,
      code: item.product_code || "",
      quantity: Number(item.quantity || 0),
      amount: Number(item.line_total || 0),
      cost: Number(item.line_cost || 0)
    }))
  }));
}

export async function commitSalesExchange({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_sales_exchange", { businessId, idempotencyKey, payload });
}

export async function getCloudBranchStoreCredits(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const [credits, transactions] = await Promise.all([
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/customer_store_credits?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/customer_store_credit_transactions?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    ))
  ]);
  credits.reverse();
  transactions.reverse();
  const history = new Map();
  for (const row of Array.isArray(transactions) ? transactions : []) {
    const list = history.get(String(row.credit_id)) || [];
    list.push({
      id: row.id,
      type: row.transaction_type,
      amount: Number(row.amount || 0),
      balanceAfter: Number(row.balance_after || 0),
      saleId: row.sale_id || "",
      note: row.note || "",
      date: row.created_at
    });
    history.set(String(row.credit_id), list);
  }
  return (Array.isArray(credits) ? credits : []).map(row => ({
    ...row,
    cloudCreditId: row.id,
    customerId: row.customer_id,
    saleId: row.source_sale_id || "",
    exchangeId: row.reference || "",
    amount: Number(row.original_amount || 0),
    remaining: Number(row.remaining || 0),
    date: row.created_at,
    status: row.status,
    history: history.get(String(row.id)) || []
  }));
}

export async function issueCustomerStoreCredit({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("issue_customer_store_credit", {
    businessId, idempotencyKey, payload
  });
}

export async function redeemCustomerStoreCredit({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("redeem_customer_store_credit", {
    businessId, idempotencyKey, payload
  });
}

export async function commitCustomerProfile({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_customer_profile", {
    businessId, idempotencyKey, payload
  });
}

export async function commitCustomerPayment({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_customer_payment", {
    businessId, idempotencyKey, payload
  });
}

export async function commitExpense({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_expense", {
    businessId, idempotencyKey, payload
  });
}

export async function getCloudBranchExpenses(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/expenses?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.sort((a, b) =>
    String(b.expense_date || "").localeCompare(String(a.expense_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  return rows.map(item => ({
    ...item,
    date: item.expense_date,
    createdAt: item.created_at,
    amount: Number(item.amount || 0)
  }));
}

export async function commitSupplierPayment({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_supplier_payment", {
    businessId, idempotencyKey, payload
  });
}


export async function closeCashRegisterDay({ branchId, closingDate, countedBalances, note = "" }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  if (!isValidCashRegisterClosingDate(closingDate)) {
    throw new Error("Closing date durust nahi.");
  }
  const allowed = ["cash", "jazzcash", "easypaisa", "bank", "card", "other"];
  const cleanCounts = {};
  for (const method of allowed) {
    const raw = countedBalances?.[method];
    if (raw === "" || raw === null || raw === undefined) continue;
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999) {
      throw new Error("Counted amount durust nahi: " + method);
    }
    cleanCounts[method] = Math.round(amount * 100) / 100;
  }
  if (!Object.keys(cleanCounts).length) throw new Error("Kam az kam aik account ka counted balance enter karein.");
  const cleanNote = String(note || "").trim();
  if (cleanNote.length > 1000) throw new Error("Closing note 1000 characters se zyada nahi ho sakta.");
  const result = await request(
    "/rest/v1/rpc/close_cash_register_day",
    { method: "POST", body: JSON.stringify({
      p_business_id: session.business_id,
      p_branch_id: branchId,
      p_closing_date: closingDate,
      p_counted_balances: cleanCounts,
      p_note: cleanNote || null
    }) },
    session.access_token
  );
  if (!result?.success || !result.closing_id || !result.variances) {
    throw new Error("Daily closing save confirm nahi ho saka.");
  }
  return result;
}

export async function createCashOpeningBalance({ branchId, paymentMethod, amount, reference = "" }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const value = Number(amount);
  const method = String(paymentMethod || "").trim().toLowerCase();
  const cleanReference = String(reference || "").trim();
  if (!Number.isFinite(value) || value <= 0 || value > 999999999999) {
    throw new Error("Opening balance ki valid amount enter karein.");
  }
  if (!["cash", "jazzcash", "easypaisa", "bank", "card", "other"].includes(method)) {
    throw new Error("Payment method durust nahi.");
  }
  if (cleanReference.length > 160) throw new Error("Reference 160 characters se zyada nahi ho sakta.");
  const result = await request(
    "/rest/v1/rpc/create_cash_opening_balance",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: branchId,
        p_payment_method: method,
        p_amount: Math.round(value * 100) / 100,
        p_idempotency_key: createCloudIdempotencyKey(),
        p_reference: cleanReference || null
      })
    },
    session.access_token
  );
  if (!result?.success || !result.entry_id) {
    throw new Error("Opening balance save confirm nahi ho saka.");
  }
  return result;
}

export async function getCashRegisterClosings(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/cash_register_closings?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.sort((a, b) =>
    String(b.closing_date || "").localeCompare(String(a.closing_date || "")) ||
    String(b.closed_at || "").localeCompare(String(a.closed_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
}

export async function getCashLedgerSummary(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const result = await request(
    "/rest/v1/rpc/get_cash_ledger_summary",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: branchId
      })
    },
    session.access_token
  );
  if (!result || result.branch_id !== branchId || !Array.isArray(result.methods) || !result.totals) {
    throw new Error("Cash ledger summary response verify nahi ho saka.");
  }
  return result;
}

export async function getCloudCashLedgerEntries(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/cash_ledger_entries?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.sort((a, b) =>
    String(b.occurred_at || b.created_at || "").localeCompare(String(a.occurred_at || a.created_at || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  return rows.map(entry => ({
    ...entry,
    date: entry.occurred_at || entry.created_at,
    type: entry.entry_type,
    paymentMethod: entry.payment_method,
    referenceLabel: entry.reference || entry.source_table,
    party: entry.party_label || "",
    amount: Number(entry.amount || 0)
  }));
}

export async function getCloudBranchPurchases(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const filter = `business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`;
  const [purchaseRows, supplierRows] = await Promise.all([
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/purchases?select=*&${filter}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    getCloudBranchSuppliers(branchId)
  ]);
  purchaseRows.sort((a, b) =>
    String(b.purchase_date || "").localeCompare(String(a.purchase_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  const purchaseIds = purchaseRows.map(row => row.id);
  const [itemRows, allocationRows] = purchaseIds.length
    ? await Promise.all([
        fetchRowsByForeignIds({ table: "purchase_items", foreignKey: "purchase_id", ids: purchaseIds, businessId: session.business_id, accessToken: session.access_token }),
        fetchRowsByForeignIds({ table: "supplier_payment_allocations", foreignKey: "purchase_id", ids: purchaseIds, businessId: session.business_id, accessToken: session.access_token })
      ])
    : [[], []];
  const suppliersById = new Map(supplierRows.map(item => [String(item.id), item]));
  const itemsByPurchase = new Map();
  for (const item of Array.isArray(itemRows) ? itemRows : []) {
    const key = String(item.purchase_id);
    if (!itemsByPurchase.has(key)) itemsByPurchase.set(key, []);
    itemsByPurchase.get(key).push({
      productId: item.product_id,
      productName: item.product_name,
      code: item.product_code || "",
      qty: Number(item.quantity || 0),
      purchasePrice: Number(item.purchase_price || 0),
      total: Number(item.line_total || 0)
    });
  }
  const allocatedByPurchase = new Map();
  for (const allocation of Array.isArray(allocationRows) ? allocationRows : []) {
    const key = String(allocation.purchase_id);
    allocatedByPurchase.set(key, (allocatedByPurchase.get(key) || 0) + Number(allocation.amount || 0));
  }
  return (Array.isArray(purchaseRows) ? purchaseRows : []).map(purchase => {
    const supplier = suppliersById.get(String(purchase.supplier_id));
    const paid = Number(purchase.paid || 0);
    const recordedPaid = Number((allocatedByPurchase.get(String(purchase.id)) || 0).toFixed(2));
    return {
      ...purchase,
      id: purchase.id,
      supplierId: purchase.supplier_id,
      supplier: purchase.supplier_name || supplier?.name || "Unknown supplier",
      phone: purchase.supplier_phone || supplier?.phone || "",
      address: purchase.supplier_address || supplier?.address || "",
      invoiceNo: purchase.invoice_number || "",
      date: purchase.purchase_date,
      total: Number(purchase.total || 0),
      paid,
      remaining: Number(purchase.remaining || 0),
      recordedPaid,
      paymentDetailGap: Number(Math.max(0, paid - recordedPaid).toFixed(2)),
      items: itemsByPurchase.get(String(purchase.id)) || []
    };
  });
}

export async function getCloudBranchSupplierPayments(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const [eventRows, suppliers, purchases] = await Promise.all([
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/supplier_payment_events?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    getCloudBranchSuppliers(branchId),
    getCloudBranchPurchases(branchId)
  ]);
  eventRows.sort((a, b) =>
    String(b.payment_date || "").localeCompare(String(a.payment_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  const eventIds = eventRows.map(event => event.id).filter(Boolean);
  const allocationRows = await fetchRowsByForeignIds({
    table: "supplier_payment_allocations", foreignKey: "payment_event_id", ids: eventIds,
    businessId: session.business_id, accessToken: session.access_token
  });
  const supplierById = new Map(suppliers.map(item => [String(item.id), item]));
  const purchaseById = new Map(purchases.map(item => [String(item.id), item]));
  const allocationsByEvent = new Map();
  for (const allocation of Array.isArray(allocationRows) ? allocationRows : []) {
    const key = String(allocation.payment_event_id);
    const purchase = purchaseById.get(String(allocation.purchase_id));
    if (!allocationsByEvent.has(key)) allocationsByEvent.set(key, []);
    allocationsByEvent.get(key).push({
      purchaseId: allocation.purchase_id,
      invoiceNo: purchase?.invoiceNo || String(allocation.purchase_id).slice(0, 8),
      amount: Number(allocation.amount || 0)
    });
  }
  return eventRows.map(event => {
    const supplier = supplierById.get(String(event.supplier_id));
    const allocations = allocationsByEvent.get(String(event.id)) || [];
    const allocatedAmount = Number(allocations.reduce((sum, item) => sum + item.amount, 0).toFixed(2));
    return {
      ...event,
      id: event.id,
      supplierId: event.supplier_id,
      supplier: event.supplier_name || supplier?.name || "Unknown supplier",
      phone: supplier?.phone || "",
      amount: Number(event.amount || 0),
      allocatedAmount,
      allocationGap: Number(Math.max(0, Number(event.amount || 0) - allocatedAmount).toFixed(2)),
      allocations,
      method: event.payment_method || "cash",
      date: event.payment_date,
      note: event.note || "",
      reference: event.reference || ""
    };
  });
}

export async function getCloudBranchSuppliers(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  if (session.offline) {
    throw new Error("Offline session mein cloud suppliers load nahi ho sakte.");
  }

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/suppliers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));

  return rows.map(supplier => ({
    ...supplier,
    cloud_id: supplier.id,
    id: supplier.id
  })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

export async function saveCloudSupplier({ branchId, supplierId = null, payload }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Supplier save karne ke liye online cloud session aur active branch zaroori hai.");
  }
  const body = {
    name: String(payload?.name || "").trim(),
    phone: String(payload?.phone || "").trim() || null,
    company: String(payload?.company || "").trim() || null,
    address: String(payload?.address || "").trim() || null,
    notes: String(payload?.notes || "").trim() || null,
    updated_at: new Date().toISOString()
  };
  if (!body.name) throw new Error("Supplier name required hai.");

  const path = supplierId
    ? `/rest/v1/suppliers?id=eq.${encodeURIComponent(supplierId)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`
    : "/rest/v1/suppliers";
  const response = await request(path, {
    method: supplierId ? "PATCH" : "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(supplierId ? body : {
      ...body,
      business_id: session.business_id,
      branch_id: branchId
    })
  }, session.access_token);
  if (!Array.isArray(response) || !response[0]?.id) {
    throw new Error("Supplier save confirm nahi hua. Permission aur branch access check karein.");
  }
  return response[0];
}

export async function deleteCloudSupplier({ branchId, supplierId }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || !supplierId || session.offline) {
    throw new Error("Supplier remove karne ke liye online cloud session aur active branch zaroori hai.");
  }
  await request(
    `/rest/v1/suppliers?id=eq.${encodeURIComponent(supplierId)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`,
    { method: "DELETE", headers: { Prefer: "return=minimal" } },
    session.access_token
  );
  return true;
}

// Cloud inventory APIs. Product stock is changed only through the audited RPC.
export async function getCloudBranchInventory(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur active branch inventory load karne ke liye zaroori hai.");
  }
  const business = encodeURIComponent(session.business_id);
  const branch = encodeURIComponent(branchId);
  const [productRows, categoryRows, movementRows] = await Promise.all([
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/products?select=*&business_id=eq.${business}&branch_id=eq.${branch}&is_active=eq.true&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/product_categories?select=id,name,created_at&business_id=eq.${business}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/stock_movements?select=*&business_id=eq.${business}&branch_id=eq.${branch}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    ))
  ]);
  const categoriesByName = categoryRows.slice().sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const categoryById = new Map(categoriesByName.map(row => [String(row.id), row.name]));
  const products = productRows.map(row => ({
    ...row,
    cloud_id: row.id,
    category: categoryById.get(String(row.category_id)) || "",
    purchase: Number(row.purchase_price || 0),
    sale: Number(row.sale_price || 0),
    quantity: Number(row.quantity || 0),
    minimumStock: Number(row.minimum_stock ?? 5)
  })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const stockMovements = movementRows.slice().reverse().map(row => ({
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    productCode: row.product_code || "",
    movementType: row.movement_type,
    previousQuantity: Number(row.previous_quantity),
    quantityChange: Number(row.quantity_change),
    newQuantity: Number(row.new_quantity),
    reason: row.reason,
    createdAt: row.created_at
  }));
  return {
    products,
    categories: categoriesByName.map(row => row.name),
    categoryRows: categoriesByName,
    stockMovements
  };
}

export async function saveCloudInventoryProduct({ branchId, product }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Product save karne ke liye online cloud session aur active branch zaroori hai.");
  }
  const categories = await request(
    `/rest/v1/product_categories?select=id,name&business_id=eq.${encodeURIComponent(session.business_id)}&name=eq.${encodeURIComponent(String(product?.category || ""))}&limit=1`,
    {}, session.access_token
  );
  if (!Array.isArray(categories) || !categories[0]?.id) {
    throw new Error("Selected category cloud database mein nahi mili. Inventory refresh karein.");
  }
  const payload = {
    p_business_id: session.business_id,
    p_branch_id: branchId,
    p_product_id: product.id,
    p_name: String(product.name || "").trim(),
    p_code: String(product.code || "").trim(),
    p_barcode: String(product.barcode || "").trim() || null,
    p_sku: String(product.sku || "").trim() || null,
    p_category_id: categories[0].id,
    p_purchase_price: Number(product.purchase || 0),
    p_sale_price: Number(product.sale || 0),
    p_minimum_stock: Number(product.minimumStock ?? 5),
    p_opening_quantity: Number(product.quantity || 0)
  };
  const result = await request("/rest/v1/rpc/save_inventory_product", {
    method: "POST",
    body: JSON.stringify(payload)
  }, session.access_token);
  if (!result?.success || !result?.product?.id) {
    throw new Error("Cloud product save confirm nahi ho saka.");
  }
  return result.product;
}

export async function adjustCloudInventoryStock({ branchId, productId, expectedQuantity, newQuantity, reason, movementType, idempotencyKey }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Stock update ke liye online cloud session aur active branch zaroori hai.");
  }
  const result = await request("/rest/v1/rpc/adjust_inventory_stock", {
    method: "POST",
    body: JSON.stringify({
      target_business_id: session.business_id,
      target_branch_id: branchId,
      target_product_id: productId,
      target_expected_quantity: Number(expectedQuantity),
      target_new_quantity: Number(newQuantity),
      target_reason: String(reason || "").trim(),
      target_movement_type: movementType,
      target_idempotency_key: idempotencyKey
    })
  }, session.access_token);
  if (!result?.success || !result?.movement_id) {
    throw new Error("Cloud stock adjustment confirm nahi ho saki.");
  }
  return result;
}

export async function archiveCloudInventoryProduct({ branchId, productId }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || !productId || session.offline) {
    throw new Error("Product archive karne ke liye online cloud session aur active branch zaroori hai.");
  }
  const result = await request("/rest/v1/rpc/archive_inventory_product", {
    method: "POST",
    body: JSON.stringify({
      p_business_id: session.business_id,
      p_branch_id: branchId,
      p_product_id: productId
    })
  }, session.access_token);
  if (!result?.success) throw new Error("Product archive confirm nahi hua.");
  return true;
}

export async function saveCloudInventoryCategory({ name, oldName = "" }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Category update ke liye online cloud session zaroori hai.");
  }
  const cleanName = String(name || "").trim();
  if (!cleanName || cleanName.length > 100) throw new Error("Category name 1 se 100 characters ka hona chahiye.");
  const business = encodeURIComponent(session.business_id);
  const existing = await request(
    `/rest/v1/product_categories?select=id,name&business_id=eq.${business}&name=eq.${encodeURIComponent(cleanName)}&limit=1`,
    {}, session.access_token
  );
  if (Array.isArray(existing) && existing.length && existing[0].name.toLowerCase() !== String(oldName).toLowerCase()) {
    throw new Error("Ye category pehle se maujood hai.");
  }
  if (oldName) {
    const oldRows = await request(
      `/rest/v1/product_categories?select=id&business_id=eq.${business}&name=eq.${encodeURIComponent(String(oldName))}&limit=1`,
      {}, session.access_token
    );
    if (!Array.isArray(oldRows) || !oldRows[0]?.id) throw new Error("Purani category cloud database mein nahi mili.");
    const rows = await request(
      `/rest/v1/product_categories?id=eq.${encodeURIComponent(oldRows[0].id)}&business_id=eq.${business}`,
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ name: cleanName }) },
      session.access_token
    );
    if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Category rename save nahi hui.");
    return rows[0];
  }
  const rows = await request("/rest/v1/product_categories", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ business_id: session.business_id, name: cleanName })
  }, session.access_token);
  if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Category save nahi hui.");
  return rows[0];
}

export async function deleteCloudInventoryCategory(name) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Category delete ke liye online cloud session zaroori hai.");
  }
  const business = encodeURIComponent(session.business_id);
  const rows = await request(
    `/rest/v1/product_categories?select=id&business_id=eq.${business}&name=eq.${encodeURIComponent(String(name || ""))}&limit=1`,
    {}, session.access_token
  );
  if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Category cloud database mein nahi mili.");
  const products = await request(
    `/rest/v1/products?select=id&business_id=eq.${business}&category_id=eq.${encodeURIComponent(rows[0].id)}&limit=1`,
    {}, session.access_token
  );
  if (Array.isArray(products) && products.length) throw new Error("Is category mein products hain. Pehle products ki category change karein.");
  await request(
    `/rest/v1/product_categories?id=eq.${encodeURIComponent(rows[0].id)}&business_id=eq.${business}`,
    { method: "DELETE", headers: { Prefer: "return=minimal" } },
    session.access_token
  );
  return true;
}





// Support tickets are business-scoped for submitters and platform-admin-only for
// cross-business administration. PostgreSQL RLS is the final authorization layer.
export async function createSupportTicket({ name, contact, subject, message }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.user?.id || !session?.business_id || session.offline) {
    throw new Error("Support ticket submit karne ke liye online business login zaroori hai.");
  }
  const payload = {
    business_id: session.business_id,
    created_by: session.user.id,
    requester_name: String(name || "").trim(),
    requester_contact: String(contact || "").trim(),
    subject: String(subject || "General inquiry").trim() || "General inquiry",
    message: String(message || "").trim()
  };
  if (!payload.requester_name || payload.requester_name.length > 120) throw new Error("Name 1 se 120 characters ka hona chahiye.");
  if (payload.requester_contact.length < 3 || payload.requester_contact.length > 160) throw new Error("Phone/email 3 se 160 characters ka hona chahiye.");
  if (!payload.subject || payload.subject.length > 160) throw new Error("Subject 1 se 160 characters ka hona chahiye.");
  if (!payload.message || payload.message.length > 5000) throw new Error("Message 1 se 5000 characters ka hona chahiye.");

  const rows = await request("/rest/v1/support_tickets", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(payload)
  }, session.access_token);
  if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Support ticket database mein save confirm nahi hui.");
  return rows[0];
}

export async function getMySupportTickets() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.user?.id || !session?.business_id || session.offline) {
    throw new Error("Apni support tickets dekhne ke liye online login zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/support_tickets?select=id,subject,message,status,admin_reply,created_at,updated_at&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.reverse();
}

export async function getPlatformSupportTickets() {
  const session = getCurrentSession();
  if (!session?.access_token || session.offline || session.platform_admin !== true) {
    throw new Error("Support Inbox sirf verified platform admin ke liye available hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/support_tickets?select=id,business_id,created_by,requester_name,requester_contact,subject,message,status,admin_reply,created_at,updated_at&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.reverse();
}

export async function updatePlatformSupportTicket({ ticketId, status, adminNote }) {
  const session = getCurrentSession();
  if (!session?.access_token || session.offline || session.platform_admin !== true) {
    throw new Error("Support ticket update sirf verified platform admin kar sakta hai.");
  }
  if (!ticketId) throw new Error("Ticket ID missing hai.");
  if (!["open", "in_progress", "resolved"].includes(status)) throw new Error("Ticket status durust nahi.");
  const note = String(adminNote || "").trim();
  if (note.length > 5000) throw new Error("Admin note 5000 characters se zyada nahi ho sakta.");
  const rows = await request(
    `/rest/v1/support_tickets?id=eq.${encodeURIComponent(ticketId)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status, admin_reply: note || null, updated_at: new Date().toISOString() })
    },
    session.access_token
  );
  if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Ticket update nahi hui. Platform admin permission check karein.");
  return rows[0];
}


export async function askBusinessAgent({ message, branchId, context = {} }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("AI Agent ke liye online Supabase login zaroori hai.");
  }
  const cleanMessage = String(message || "").trim();
  const cleanBranchId = String(branchId || "").trim();
  if (!cleanMessage || cleanMessage.length > 1200) {
    throw new Error("Sawal 1,200 characters se chhota hona chahiye.");
  }
  if (!cleanBranchId) throw new Error("Active branch select nahi hui.");
  return request(
    "/functions/v1/business-agent",
    {
      method: "POST",
      body: JSON.stringify({
        message: cleanMessage,
        branch_id: cleanBranchId,
        context
      })
    },
    session.access_token
  );
}

function getOrCreateBusinessDeviceId(businessId) {
  const key = "alsyed_suite_device_" + businessId;
  let deviceId = localStorage.getItem(key);
  if (!deviceId) {
    deviceId = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, char => {
          const random = Math.random() * 16 | 0;
          return (char === "x" ? random : (random & 3 | 8)).toString(16);
        });
    localStorage.setItem(key, deviceId);
  }
  return deviceId;
}

export function getCurrentBusinessDeviceId() {
  const session = getCurrentSession();
  return session?.business_id ? getOrCreateBusinessDeviceId(session.business_id) : "";
}

function getBusinessDeviceName() {
  const agent = String(navigator.userAgent || "").toLowerCase();
  if (agent.includes("android")) return "Android device";
  if (agent.includes("iphone") || agent.includes("ipad")) return "Apple mobile device";
  if (agent.includes("windows")) return "Windows computer";
  if (agent.includes("mac")) return "Mac computer";
  return "Web browser";
}

async function activateBusinessDevice() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) return null;
  const deviceId = getOrCreateBusinessDeviceId(session.business_id);
  return request("/rest/v1/rpc/activate_business_device", {
    method: "POST",
    body: JSON.stringify({
      p_business_id: session.business_id,
      p_device_id: deviceId,
      p_device_name: getBusinessDeviceName()
    })
  }, session.access_token);
}

async function establishBusinessDeviceSession(session) {
  saveSession(session);
  try {
    const activation = await activateBusinessDevice();
    const updated = {
      ...session,
      device_activation_status: activation?.licensed === false ? "legacy" : "active",
      device_activation_error: null
    };
    saveSession(updated);
    return updated;
  } catch (error) {
    // Keep the authenticated owner session so they can renew the plan or free a device slot.
    // The workspace remains restricted until this installation is activated.
    const updated = {
      ...session,
      device_activation_status: "blocked",
      device_activation_error: String(error?.message || "Device activation required.")
    };
    saveSession(updated);
    return updated;
  }
}

export async function retryBusinessDeviceActivation() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Device activation retry ke liye online login zaroori hai.");
  }
  return establishBusinessDeviceSession(session);
}

export async function getBusinessDevices() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Device list dekhne ke liye online login zaroori hai.");
  }
  return request(
    "/rest/v1/business_device_activations?select=device_id,device_name,activated_at,last_seen_at,is_active&business_id=eq." +
      encodeURIComponent(session.business_id) + "&order=activated_at.desc",
    {}, session.access_token
  );
}

export async function deactivateBusinessDevice(deviceId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Device deactivate karne ke liye online login zaroori hai.");
  }
  const result = await request("/rest/v1/rpc/deactivate_business_device", {
    method: "POST",
    body: JSON.stringify({ p_business_id: session.business_id, p_device_id: deviceId })
  }, session.access_token);
  if (!result?.success) throw new Error("Device deactivate confirm nahi hua.");
  return result;
}

export async function getBusinessSubscriptionPayments() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Payment history ke liye online login zaroori hai.");
  }
  return request(
    "/rest/v1/business_subscription_payments?select=id,requested_plan,amount,currency,payment_method,payment_reference,payer_note,status,admin_note,created_at,reviewed_at&business_id=eq." +
      encodeURIComponent(session.business_id) + "&order=created_at.desc&limit=50",
    {}, session.access_token
  );
}

export async function submitBusinessSubscriptionPayment({ requestedPlan, amount, paymentMethod, paymentReference, payerNote = "" }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Payment request ke liye online login zaroori hai.");
  }
  const amountText = String(amount ?? "").trim();
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(amountText)) {
    throw new Error("Amount mein maximum 2 decimal places allowed hain.");
  }
  const value = Number(amountText);
  const reference = String(paymentReference || "").trim();
  const note = String(payerNote || "").trim();
  if (!["basic", "pro"].includes(requestedPlan)) throw new Error("Valid subscription plan select karein.");
  if (!Number.isFinite(value) || value <= 0 || value > 999999999999.99) throw new Error("Valid payment amount enter karein.");
  if (!["jazzcash", "easypaisa", "bank"].includes(paymentMethod)) throw new Error("JazzCash, Easypaisa ya Bank select karein.");
  if (reference.length < 4 || reference.length > 120) throw new Error("Transaction/reference number 4 se 120 characters ka hona chahiye.");
  if (note.length > 500) throw new Error("Payment note 500 characters se chhota rakhein.");
  const result = await request("/rest/v1/rpc/submit_business_subscription_payment", {
    method: "POST",
    body: JSON.stringify({
      p_business_id: session.business_id,
      p_requested_plan: requestedPlan,
      p_amount: value,
      p_payment_method: paymentMethod,
      p_payment_reference: reference,
      p_payer_note: note || null
    })
  }, session.access_token);
  if (!result?.success || !result?.payment_id || result.status !== "pending") {
    throw new Error("Payment request submit confirm nahi hui.");
  }
  return result;
}

async function callPlatformSubscriptionReview(payload) {
  const session = getCurrentSession();
  if (!session?.access_token || session.offline) throw new Error("Platform review ke liye online login zaroori hai.");
  if (session.platform_admin !== true) throw new Error("Trusted platform administrator access required.");
  return request("/functions/v1/review-subscription-payment", {
    method: "POST",
    body: JSON.stringify(payload)
  }, session.access_token);
}

export async function getPlatformPendingSubscriptionPayments() {
  const result = await callPlatformSubscriptionReview({ action: "list_pending" });
  return Array.isArray(result) ? result : [];
}

export async function reviewPlatformSubscriptionPayment({ paymentId, decision, adminNote = "", verifiedAmount, periodDays, maxDevices }) {
  if (!["approved", "rejected"].includes(decision)) throw new Error("Review decision durust nahi.");
  const payload = { action: "review", payment_id: paymentId, decision, admin_note: String(adminNote || "").trim() || null };
  if (decision === "approved") {
    payload.verified_amount = Number(verifiedAmount);
    payload.period_days = Number(periodDays);
    payload.max_devices = Number(maxDevices);
  }
  return callPlatformSubscriptionReview(payload);
}

export async function getBusinessSubscription() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) return null;
  const rows = await request(
    `/rest/v1/business_subscriptions?select=plan_code,status,trial_started_at,trial_ends_at,current_period_starts_at,current_period_ends_at,max_devices&business_id=eq.${encodeURIComponent(session.business_id)}&limit=1`,
    {}, session.access_token
  );
  return Array.isArray(rows) ? (rows[0] || null) : null;
}

export async function getCashRegisterTransactions(branchId = "") {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/cash_register_transactions?select=*&business_id=eq.${encodeURIComponent(session.business_id)}${branchId ? `&branch_id=eq.${encodeURIComponent(branchId)}` : ""}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.reverse();
}

export async function createCashRegisterRequest({ transactionType, amount, reason, notes, branchId }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !session?.user?.id || session.offline) {
    throw new Error("Online login aur business access zaroori hai.");
  }

  const value = Number(amount);
  const cleanReason = String(reason || "").trim();
  const cleanNotes = String(notes || "").trim();
  if (!["cash_in", "cash_out"].includes(transactionType) || !Number.isFinite(value) || value <= 0) {
    throw new Error("Cash type aur valid amount enter karein.");
  }
  if (!cleanReason) throw new Error("Cash movement ki wajah zaroor likhein.");
  if (value > 999999999999 || cleanReason.length > 200 || cleanNotes.length > 1000) {
    throw new Error("Amount, reason ya notes allowed limit se zyada hain.");
  }
  if (!branchId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(branchId))) {
    throw new Error("Cash request ke liye valid branch select karein.");
  }

  const result = await request(
    "/rest/v1/rpc/create_cash_register_request",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: branchId,
        p_transaction_type: transactionType,
        p_amount: Math.round(value * 100) / 100,
        p_reason: cleanReason,
        p_notes: cleanNotes || null
      })
    },
    session.access_token
  );
  if (!result?.success || !result.request_id) {
    throw new Error("Cash request save confirm nahi ho saki.");
  }
  return result;
}

export async function reviewCashRegisterRequest(id, status, reviewNote = "") {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !session?.user?.id || session.offline) {
    throw new Error("Online login aur business access zaroori hai.");
  }
  const cleanReviewNote = String(reviewNote || "").trim();
  if (!["approved", "rejected"].includes(status)) {
    throw new Error("Review status durust nahi.");
  }
  if (cleanReviewNote.length > 1000) {
    throw new Error("Admin review note 1000 characters se zyada nahi ho sakta.");
  }

  const result = await request(
    "/rest/v1/rpc/review_cash_register_request",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_request_id: id,
        p_status: status,
        p_review_note: cleanReviewNote || null
      })
    },
    session.access_token
  );
  if (!result?.success || result.request_id !== id || result.status !== status) {
    throw new Error("Cash request review confirm nahi ho saki.");
  }
  return result;
}

export async function getBusinessBranches() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  return request(
    `/rest/v1/branches?select=id,business_id,name,code,is_default,is_active,created_at&business_id=eq.${encodeURIComponent(session.business_id)}&order=is_default.desc,name.asc`,
    {},
    session.access_token
  );
}

export async function getCurrentBranchPermissions(branchId) {
  const session = getCurrentSession();
  const cleanBranchId = String(branchId || "").trim();
  if (!session?.access_token || !session?.business_id || !cleanBranchId || session.offline) {
    return {};
  }
  const result = await request(
    "/rest/v1/rpc/get_current_branch_permissions",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: cleanBranchId
      })
    },
    session.access_token
  );
  return result && typeof result === "object" && !Array.isArray(result) ? result : {};
}

export async function createBusinessBranch({ name, code }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  const branchName = String(name || "").trim();
  const branchCode = String(code || "").trim().toUpperCase();

  if (!branchName) throw new Error("Branch ka naam zaroori hai.");
  if (branchName.length > 80 || branchCode.length > 20) {
    throw new Error("Branch name ya code bohat lamba hai.");
  }

  const rows = await request(
    "/rest/v1/branches",
    {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        business_id: session.business_id,
        name: branchName,
        code: branchCode || null,
        is_default: false,
        is_active: true
      })
    },
    session.access_token
  );

  return rows?.[0] || null;
}

export async function updateBusinessBranch(branchId, { name, code }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  const branchName = String(name || "").trim();
  const branchCode = String(code || "").trim().toUpperCase();
  if (!branchName) throw new Error("Branch ka naam zaroori hai.");
  if (branchName.length > 80 || branchCode.length > 20) {
    throw new Error("Branch name ya code bohat lamba hai.");
  }

  const rows = await request(
    `/rest/v1/branches?id=eq.${encodeURIComponent(branchId)}&business_id=eq.${encodeURIComponent(session.business_id)}&is_default=eq.false`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        name: branchName,
        code: branchCode || null,
        updated_at: new Date().toISOString()
      })
    },
    session.access_token
  );

  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Branch update nahi hui. Default branch ka naam yahan se change nahi hota.");
  }
  return rows[0];
}

export async function setBusinessBranchActive(branchId, isActive) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }

  const rows = await request(
    `/rest/v1/branches?id=eq.${encodeURIComponent(branchId)}&business_id=eq.${encodeURIComponent(session.business_id)}&is_default=eq.false`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ is_active: Boolean(isActive), updated_at: new Date().toISOString() })
    },
    session.access_token
  );

  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Branch update nahi hui. Default branch ko deactivate nahi kar sakte.");
  }
  return rows[0];
}

/**
 * Secure branch assignment APIs. These records are protected by branch_memberships
 * RLS; only a signed-in business admin can create, edit, or remove assignments.
 * userId must already belong to Supabase Auth (staff invitation is a separate flow).
 */
export async function getBranchMemberships(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }
  if (!branchId) throw new Error("Branch select karein.");

  return request(
    `/rest/v1/branch_memberships?select=business_id,branch_id,user_id,role,permissions,is_active,created_at,updated_at&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc`,
    {},
    session.access_token
  );
}

export async function saveBranchMembership({ branchId, userId, role = "staff", permissions = {}, isActive = true }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }
  if (!branchId || !userId) throw new Error("Branch aur existing Auth user ID zaroori hain.");
  if (!["admin", "manager", "staff"].includes(role)) {
    throw new Error("Staff role durust nahi.");
  }
  if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
    throw new Error("Permissions object durust nahi.");
  }
  const normalizedPermissions = normalizeBranchPermissions(permissions);

  const rows = await request(
    "/rest/v1/branch_memberships?on_conflict=branch_id,user_id",
    {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        business_id: session.business_id,
        branch_id: branchId,
        user_id: userId,
        role,
        permissions: normalizedPermissions,
        is_active: Boolean(isActive),
        updated_at: new Date().toISOString()
      })
    },
    session.access_token
  );
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Branch staff assignment save nahi hui.");
  }
  return rows[0];
}

export async function inviteBranchStaff({ email, branchId, role = "staff", permissions = {} }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Staff invitation ke liye online admin session aur branch zaroori hai.");
  }
  if (session.role !== "admin") {
    throw new Error("Sirf business admin staff invitation bhej sakta hai.");
  }
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Staff email address durust enter karein.");
  }
  if (!branchId) throw new Error("Branch select karein.");
  if (!["staff", "manager", "admin"].includes(role)) throw new Error("Staff role durust nahi.");
  const normalizedPermissions = normalizeBranchPermissions(permissions);

  const result = await request("/functions/v1/invite-branch-staff", {
    method: "POST",
    body: JSON.stringify({
      email: normalizedEmail,
      businessId: session.business_id,
      branchId,
      role,
      permissions: normalizedPermissions
    })
  }, session.access_token);
  if (result?.invited !== true || !result?.userId) {
    throw new Error("Staff invitation server se confirm nahi hui.");
  }
  return result;
}

export async function removeBranchMembership(branchId, userId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id) {
    throw new Error("Login session ya business access nahi mila.");
  }
  if (!branchId || !userId) throw new Error("Branch aur user ID zaroori hain.");

  await request(
    `/rest/v1/branch_memberships?business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&user_id=eq.${encodeURIComponent(userId)}`,
    { method: "DELETE" },
    session.access_token
  );
  return true;
}

/**
 * Cloud transaction RPC client.
 *
 * These calls are intentionally separate from the current local POS/Purchase
 * screens until the matching SQL RPC migrations are verified and deployed.
 * The database, not this browser client, must calculate totals and authorize
 * every product, customer, supplier, voucher, and stock change.
 */
async function callCloudTransactionRpc(functionName, { businessId, idempotencyKey, payload }) {
  const session = getCurrentSession();
  validateCloudTransactionInput({ businessId, idempotencyKey, payload, session });

  const result = await request(
    `/rest/v1/rpc/${functionName}`,
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: businessId,
        p_idempotency_key: idempotencyKey,
        p_payload: payload
      })
    },
    session.access_token
  );

  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error("Database ne valid transaction confirmation return nahi ki.");
  }
  return result;
}

/**
 * Requires public.commit_pos_sale(uuid, uuid, jsonb) to be deployed.
 * Keep the same idempotencyKey when retrying the same intended checkout.
 */
export async function commitPosSale({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_pos_sale", {
    businessId, idempotencyKey, payload
  });
}

/**
 * Requires public.commit_offline_pos_sale(uuid, uuid, jsonb) to be deployed.
 * Each item must include its cached expected_unit_price. This adapter is
 * intentionally not called by the POS until the reviewed database migration
 * and the complete outbox recovery workflow are deployed.
 */
export async function commitOfflinePosSale({ businessId, idempotencyKey, payload }) {
  if (!payload || !Array.isArray(payload.items) || payload.items.length === 0 ||
      payload.items.some(item =>
        !item || !Number.isFinite(Number(item.expected_unit_price)) ||
        Number(item.expected_unit_price) < 0 ||
        Number(Number(item.expected_unit_price).toFixed(2)) !== Number(item.expected_unit_price)
      )) {
    throw new Error("Offline POS replay requires a valid expected price for every item.");
  }
  if (payload.voucher_code) {
    throw new Error("Offline voucher redemption is not supported.");
  }
  return callCloudTransactionRpc("commit_offline_pos_sale", {
    businessId, idempotencyKey, payload
  });
}

/**
 * Requires public.commit_purchase(uuid, uuid, jsonb) to be deployed.
 * Keep the same idempotencyKey when retrying the same intended purchase.
 */
export async function commitPurchase({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_purchase", {
    businessId, idempotencyKey, payload
  });
}


/**
 * Read-only cloud workspace loaders.
 * These do not write to browser storage or mutate business records.
 */
export async function getCloudBranchProducts(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  if (session.offline) {
    throw new Error("Offline session mein cloud inventory load nahi ho sakti.");
  }

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/products?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&is_active=eq.true&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));

  return rows.map(product => ({
    ...product,
    purchase: Number(product.purchase_price || 0),
    sale: Number(product.sale_price || 0),
    quantity: Number(product.quantity || 0),
    code: product.code || "",
    barcode: product.barcode || "",
    sku: product.sku || "",
    cloud_id: product.id,
    id: product.id
  })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

function requireBusinessAdminSession(session, action = "Stock transfers") {
  const role = String(session?.business_role || session?.role || "").toLowerCase();
  if (!["admin", "owner"].includes(role)) {
    throw new Error(`${action} sirf business admin kar sakta hai.`);
  }
}

export async function getCloudStockTransfers() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Cloud stock transfer history ke liye online admin login zaroori hai.");
  }
  requireBusinessAdminSession(session);

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/stock_transfers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.reverse();
  return rows.map(row => ({
    id: row.id,
    sourceBranchId: row.source_branch_id,
    destinationBranchId: row.destination_branch_id,
    sourceProductId: row.source_product_id,
    destinationProductId: row.destination_product_id,
    productName: row.product_name,
    productCode: row.product_code,
    quantity: Number(row.quantity),
    sourcePreviousQuantity: Number(row.source_previous_quantity),
    sourceNewQuantity: Number(row.source_new_quantity),
    destinationPreviousQuantity: Number(row.destination_previous_quantity),
    destinationNewQuantity: Number(row.destination_new_quantity),
    note: row.note || "",
    createdAt: row.created_at
  }));
}

export async function commitCloudStockTransfer({
  sourceBranchId,
  destinationBranchId,
  productId,
  quantity,
  note = "",
  idempotencyKey
}) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !session?.user?.id || session.offline) {
    throw new Error("Stock transfer ke liye online Supabase login zaroori hai.");
  }
  requireBusinessAdminSession(session);

  const amount = Number(quantity);
  const cleanNote = String(note || "").trim();
  if (!sourceBranchId || !destinationBranchId || sourceBranchId === destinationBranchId || !productId) {
    throw new Error("Source branch, destination branch aur product select karein.");
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999 || Number(amount.toFixed(3)) !== amount) {
    throw new Error("Transfer quantity positive honi chahiye aur maximum 3 decimal places allowed hain.");
  }
  if (cleanNote.length > 500) throw new Error("Transfer note 500 characters se zyada nahi ho sakta.");
  if (!idempotencyKey || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    throw new Error("Secure transfer request key generate nahi hui. Dobara try karein.");
  }

  const result = await request("/rest/v1/rpc/commit_stock_transfer", {
    method: "POST",
    body: JSON.stringify({
      p_business_id: session.business_id,
      p_source_branch_id: sourceBranchId,
      p_destination_branch_id: destinationBranchId,
      p_source_product_id: productId,
      p_quantity: amount,
      p_note: cleanNote || null,
      p_idempotency_key: idempotencyKey
    })
  }, session.access_token);

  if (!result?.success || !result?.transfer_id) {
    throw new Error("Cloud database ne stock transfer confirm nahi kiya.");
  }
  return result;
}

export async function getCloudBranchCustomers(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  if (session.offline) {
    throw new Error("Offline session mein cloud customers load nahi ho sakte.");
  }

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/customers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));

  return rows.map(customer => ({
    ...customer,
    cloud_id: customer.id,
    id: customer.id,
    membership: customer.membership || "Basic"
  })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}



export function getCloudSessionContext() {
  const session = getCurrentSession();
  return {
    businessId: session?.business_id || "",
    online: Boolean(session?.access_token && session?.business_id && session?.user?.id && session.offline !== true),
    userId: session?.user?.id || ""
  };
}

export function createCloudIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  throw new Error("Secure checkout key generate nahi ho saki. Updated browser use karein.");
}

export async function getCloudBranchVouchers(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/vouchers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.map(voucher => ({
    ...voucher,
    type: voucher.discount_type,
    value: Number(voucher.discount_value),
    minPurchase: Number(voucher.min_purchase || 0),
    maxUses: voucher.max_uses,
    usedCount: Number(voucher.used_count || 0),
    expiresOn: voucher.expires_on,
    active: voucher.is_active
  })).sort((a, b) => String(a.code || "").localeCompare(String(b.code || "")));
}


export async function saveCloudVoucher({ branchId, id, code, type, value, minPurchase, maxUses, expiresOn, active }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline || !branchId) {
    throw new Error("Online admin login aur branch select karna zaroori hai.");
  }
  const cleanCode = String(code || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9_-]{3,24}$/.test(cleanCode)) throw new Error("Voucher code 3–24 valid characters ka hona chahiye.");
  const numericValue = Number(value);
  const minimum = Number(minPurchase || 0);
  const maximum = maxUses === "" || maxUses == null ? null : Number(maxUses);
  if (!["percent", "fixed"].includes(type) || !Number.isFinite(numericValue) || numericValue <= 0 || (type === "percent" && numericValue > 100)) {
    throw new Error("Voucher discount type/value valid nahi.");
  }
  if (!Number.isFinite(minimum) || minimum < 0 || (maximum !== null && (!Number.isInteger(maximum) || maximum < 1))) {
    throw new Error("Minimum purchase ya maximum uses valid nahi.");
  }
  const body = {
    business_id: session.business_id,
    branch_id: branchId,
    code: cleanCode,
    discount_type: type,
    discount_value: numericValue,
    min_purchase: minimum,
    max_uses: maximum,
    expires_on: expiresOn || null,
    is_active: Boolean(active),
    updated_at: new Date().toISOString()
  };
  const path = id
    ? `/rest/v1/vouchers?id=eq.${encodeURIComponent(id)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`
    : "/rest/v1/vouchers";
  const rows = await request(path, {
    method: id ? "PATCH" : "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(body)
  }, session.access_token);
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error("Voucher cloud mein save nahi hua.");
  return rows[0];
}

export async function deleteCloudVoucher({ branchId, id }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline || !branchId || !id) {
    throw new Error("Online admin login, branch aur voucher select karna zaroori hai.");
  }
  const rows = await request(
    `/rest/v1/vouchers?id=eq.${encodeURIComponent(id)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`,
    { method: "DELETE", headers: { Prefer: "return=representation" } },
    session.access_token
  );
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error("Voucher delete nahi hua.");
  return true;
}

export async function getCloudBranchSales(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/sales?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.sort((a, b) =>
    String(b.sale_date || "").localeCompare(String(a.sale_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  const saleIds = rows.map(sale => sale.id);
  const [saleItemRows, paymentRows, creditTransactionRows] = saleIds.length
    ? await Promise.all([
        fetchRowsByForeignIds({ table: "sale_items", foreignKey: "sale_id", ids: saleIds, businessId: session.business_id, accessToken: session.access_token }),
        fetchRowsByForeignIds({ table: "sale_payments", foreignKey: "sale_id", ids: saleIds, businessId: session.business_id, accessToken: session.access_token, filters: ["entry_type=eq.receipt"] }),
        fetchRowsByForeignIds({ table: "customer_store_credit_transactions", foreignKey: "sale_id", ids: saleIds, businessId: session.business_id, accessToken: session.access_token, filters: ["transaction_type=eq.redeem"] })
      ])
    : [[], [], []];
  const saleItemsBySale = new Map();
  for (const item of saleItemRows) {
    const list = saleItemsBySale.get(String(item.sale_id)) || [];
    list.push(item);
    saleItemsBySale.set(String(item.sale_id), list);
  }
  const paymentsBySale = new Map();
  const storeCreditBySale = new Map();
  for (const transaction of Array.isArray(creditTransactionRows) ? creditTransactionRows : []) {
    const list = storeCreditBySale.get(String(transaction.sale_id)) || [];
    list.push({
      id: transaction.id,
      creditId: transaction.credit_id,
      amount: Number(transaction.amount || 0),
      date: transaction.created_at,
      note: transaction.note || "",
      balanceAfter: Number(transaction.balance_after || 0)
    });
    storeCreditBySale.set(String(transaction.sale_id), list);
  }
  for (const payment of Array.isArray(paymentRows) ? paymentRows : []) {
    const list = paymentsBySale.get(String(payment.sale_id)) || [];
    list.push({
      id: payment.id,
      amount: Number(payment.amount || 0),
      method: payment.payment_method || "cash",
      date: payment.created_at,
      reference: payment.reference || ""
    });
    paymentsBySale.set(String(payment.sale_id), list);
  }
  return (Array.isArray(rows) ? rows : []).map(sale => ({
    ...sale,
    id: sale.invoice_number,
    cloudSaleId: sale.id,
    paymentHistory: paymentsBySale.get(String(sale.id)) || [],
    storeCreditHistory: storeCreditBySale.get(String(sale.id)) || [],
    storeCreditApplied: (storeCreditBySale.get(String(sale.id)) || []).reduce((sum, entry) => sum + entry.amount, 0),
    customer: sale.customer_name || "",
    customerId: sale.customer_id,
    customerPhone: sale.customer_phone || "",
    customerAddress: sale.customer_address || "",
    customerMembership: "",
    date: sale.sale_date,
    createdAt: sale.sale_date,
    paymentMethod: sale.payment_method || "cash",
    change: Number(sale.change_amount || 0),
    manualDiscount: Number(sale.manual_discount || 0),
    voucherDiscount: Number(sale.voucher_discount || 0),
    voucherCode: sale.voucher_code || "",
    loyaltyPointsEarned: Number(sale.loyalty_points_earned || 0),
    items: (saleItemsBySale.get(String(sale.id)) || []).map(item => ({
      cloudSaleItemId: item.id,
      returnedQuantity: Number(item.returned_quantity || 0),
      name: item.product_name,
      productId: item.product_id,
      code: item.product_code || "",
      price: Number(item.unit_price || 0),
      purchasePrice: Number(item.purchase_price || 0),
      quantity: Number(item.quantity || 0),
      discount: Number(item.discount || 0),
      total: Number(item.line_total || 0),
      cost: Number(item.line_cost || 0),
      profit: Number(item.line_profit || 0)
    }))
  }));
}


export async function getCloudBranchSalesReturns(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/sales_returns?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.reverse();
  const returnItemRows = await fetchRowsByForeignIds({
    table: "sales_return_items", foreignKey: "return_id", ids: rows.map(row => row.id),
    businessId: session.business_id, accessToken: session.access_token
  });
  const returnItemsByReturn = new Map();
  for (const item of returnItemRows) {
    const list = returnItemsByReturn.get(String(item.return_id)) || [];
    list.push(item);
    returnItemsByReturn.set(String(item.return_id), list);
  }
  return rows.map(row => ({
    id: row.id,
    cloudReturnId: row.id,
    saleId: row.invoice_number,
    cloudSaleId: row.sale_id,
    customer: row.customer_name || "Walk-in Customer",
    customerId: row.customer_id,
    amount: Number(row.amount || 0),
    appliedToDue: Number(row.applied_to_due || 0),
    refundAmount: Number(row.refund_amount || 0),
    refundMethod: row.refund_method || "",
    refundStatus: row.refund_status,
    reason: row.reason,
    restocked: row.restocked,
    date: row.created_at,
    createdAt: row.created_at,
    items: (returnItemsByReturn.get(String(row.id)) || []).map(item => ({
      saleItemId: item.sale_item_id,
      productId: item.product_id,
      name: item.product_name,
      code: item.product_code || "",
      quantity: Number(item.quantity || 0),
      amount: Number(item.amount || 0),
      cost: Number(item.cost || 0),
      restock: item.restocked
    }))
  }));
}

export async function commitSalesReturn({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_sales_return", { businessId, idempotencyKey, payload });
}

export async function confirmSalesReturnRefund({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("confirm_sales_return_refund", { businessId, idempotencyKey, payload });
}

export async function getCloudBranchSalesExchanges(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/sales_exchanges?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.reverse();
  const exchangeItemRows = await fetchRowsByForeignIds({
    table: "sales_exchange_items", foreignKey: "exchange_id", ids: rows.map(row => row.id),
    businessId: session.business_id, accessToken: session.access_token
  });
  const exchangeItemsByExchange = new Map();
  for (const item of exchangeItemRows) {
    const list = exchangeItemsByExchange.get(String(item.exchange_id)) || [];
    list.push(item);
    exchangeItemsByExchange.set(String(item.exchange_id), list);
  }
  return rows.map(row => ({
    id: row.id,
    exchangeNumber: "EXC-" + String(row.idempotency_key || row.id).replace(/-/g, "").slice(0, 12).toUpperCase(),
    saleId: row.invoice_number,
    cloudSaleId: row.sale_id,
    customer: row.customer_name || "Walk-in Customer",
    customerId: row.customer_id,
    returnValue: Number(row.return_value || 0),
    replacementValue: Number(row.replacement_value || 0),
    paymentReceived: Number(row.payment_received || 0),
    paymentMethod: row.payment_method || "",
    customerCredit: Number(row.customer_credit || 0),
    oldDue: Number(row.old_due || 0),
    newDue: Number(row.new_due || 0),
    reason: row.reason || "Exchange",
    date: row.created_at,
    items: (exchangeItemsByExchange.get(String(row.id)) || []).map(item => ({
      type: item.item_type,
      name: item.product_name,
      code: item.product_code || "",
      quantity: Number(item.quantity || 0),
      amount: Number(item.line_total || 0),
      cost: Number(item.line_cost || 0)
    }))
  }));
}

export async function commitSalesExchange({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_sales_exchange", { businessId, idempotencyKey, payload });
}

export async function getCloudBranchStoreCredits(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const [credits, transactions] = await Promise.all([
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/customer_store_credits?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/customer_store_credit_transactions?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    ))
  ]);
  credits.reverse();
  transactions.reverse();
  const history = new Map();
  for (const row of Array.isArray(transactions) ? transactions : []) {
    const list = history.get(String(row.credit_id)) || [];
    list.push({
      id: row.id,
      type: row.transaction_type,
      amount: Number(row.amount || 0),
      balanceAfter: Number(row.balance_after || 0),
      saleId: row.sale_id || "",
      note: row.note || "",
      date: row.created_at
    });
    history.set(String(row.credit_id), list);
  }
  return (Array.isArray(credits) ? credits : []).map(row => ({
    ...row,
    cloudCreditId: row.id,
    customerId: row.customer_id,
    saleId: row.source_sale_id || "",
    exchangeId: row.reference || "",
    amount: Number(row.original_amount || 0),
    remaining: Number(row.remaining || 0),
    date: row.created_at,
    status: row.status,
    history: history.get(String(row.id)) || []
  }));
}

export async function issueCustomerStoreCredit({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("issue_customer_store_credit", {
    businessId, idempotencyKey, payload
  });
}

export async function redeemCustomerStoreCredit({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("redeem_customer_store_credit", {
    businessId, idempotencyKey, payload
  });
}

export async function commitCustomerProfile({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_customer_profile", {
    businessId, idempotencyKey, payload
  });
}

export async function commitCustomerPayment({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_customer_payment", {
    businessId, idempotencyKey, payload
  });
}

export async function commitExpense({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_expense", {
    businessId, idempotencyKey, payload
  });
}

export async function getCloudBranchExpenses(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/expenses?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.sort((a, b) =>
    String(b.expense_date || "").localeCompare(String(a.expense_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  return rows.map(item => ({
    ...item,
    date: item.expense_date,
    createdAt: item.created_at,
    amount: Number(item.amount || 0)
  }));
}

export async function commitSupplierPayment({ businessId, idempotencyKey, payload }) {
  return callCloudTransactionRpc("commit_supplier_payment", {
    businessId, idempotencyKey, payload
  });
}


export async function closeCashRegisterDay({ branchId, closingDate, countedBalances, note = "" }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  if (!isValidCashRegisterClosingDate(closingDate)) {
    throw new Error("Closing date durust nahi.");
  }
  const allowed = ["cash", "jazzcash", "easypaisa", "bank", "card", "other"];
  const cleanCounts = {};
  for (const method of allowed) {
    const raw = countedBalances?.[method];
    if (raw === "" || raw === null || raw === undefined) continue;
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999) {
      throw new Error("Counted amount durust nahi: " + method);
    }
    cleanCounts[method] = Math.round(amount * 100) / 100;
  }
  if (!Object.keys(cleanCounts).length) throw new Error("Kam az kam aik account ka counted balance enter karein.");
  const cleanNote = String(note || "").trim();
  if (cleanNote.length > 1000) throw new Error("Closing note 1000 characters se zyada nahi ho sakta.");
  const result = await request(
    "/rest/v1/rpc/close_cash_register_day",
    { method: "POST", body: JSON.stringify({
      p_business_id: session.business_id,
      p_branch_id: branchId,
      p_closing_date: closingDate,
      p_counted_balances: cleanCounts,
      p_note: cleanNote || null
    }) },
    session.access_token
  );
  if (!result?.success || !result.closing_id || !result.variances) {
    throw new Error("Daily closing save confirm nahi ho saka.");
  }
  return result;
}

export async function createCashOpeningBalance({ branchId, paymentMethod, amount, reference = "" }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const value = Number(amount);
  const method = String(paymentMethod || "").trim().toLowerCase();
  const cleanReference = String(reference || "").trim();
  if (!Number.isFinite(value) || value <= 0 || value > 999999999999) {
    throw new Error("Opening balance ki valid amount enter karein.");
  }
  if (!["cash", "jazzcash", "easypaisa", "bank", "card", "other"].includes(method)) {
    throw new Error("Payment method durust nahi.");
  }
  if (cleanReference.length > 160) throw new Error("Reference 160 characters se zyada nahi ho sakta.");
  const result = await request(
    "/rest/v1/rpc/create_cash_opening_balance",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: branchId,
        p_payment_method: method,
        p_amount: Math.round(value * 100) / 100,
        p_idempotency_key: createCloudIdempotencyKey(),
        p_reference: cleanReference || null
      })
    },
    session.access_token
  );
  if (!result?.success || !result.entry_id) {
    throw new Error("Opening balance save confirm nahi ho saka.");
  }
  return result;
}

export async function getCashRegisterClosings(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/cash_register_closings?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.sort((a, b) =>
    String(b.closing_date || "").localeCompare(String(a.closing_date || "")) ||
    String(b.closed_at || "").localeCompare(String(a.closed_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
}

export async function getCashLedgerSummary(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const result = await request(
    "/rest/v1/rpc/get_cash_ledger_summary",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: branchId
      })
    },
    session.access_token
  );
  if (!result || result.branch_id !== branchId || !Array.isArray(result.methods) || !result.totals) {
    throw new Error("Cash ledger summary response verify nahi ho saka.");
  }
  return result;
}

export async function getCloudCashLedgerEntries(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/cash_ledger_entries?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  rows.sort((a, b) =>
    String(b.occurred_at || b.created_at || "").localeCompare(String(a.occurred_at || a.created_at || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  return rows.map(entry => ({
    ...entry,
    date: entry.occurred_at || entry.created_at,
    type: entry.entry_type,
    paymentMethod: entry.payment_method,
    referenceLabel: entry.reference || entry.source_table,
    party: entry.party_label || "",
    amount: Number(entry.amount || 0)
  }));
}

export async function getCloudBranchPurchases(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const filter = `business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`;
  const [purchaseRows, supplierRows] = await Promise.all([
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/purchases?select=*&${filter}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    getCloudBranchSuppliers(branchId)
  ]);
  purchaseRows.sort((a, b) =>
    String(b.purchase_date || "").localeCompare(String(a.purchase_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  const purchaseIds = purchaseRows.map(row => row.id);
  const [itemRows, allocationRows] = purchaseIds.length
    ? await Promise.all([
        fetchRowsByForeignIds({ table: "purchase_items", foreignKey: "purchase_id", ids: purchaseIds, businessId: session.business_id, accessToken: session.access_token }),
        fetchRowsByForeignIds({ table: "supplier_payment_allocations", foreignKey: "purchase_id", ids: purchaseIds, businessId: session.business_id, accessToken: session.access_token })
      ])
    : [[], []];
  const suppliersById = new Map(supplierRows.map(item => [String(item.id), item]));
  const itemsByPurchase = new Map();
  for (const item of Array.isArray(itemRows) ? itemRows : []) {
    const key = String(item.purchase_id);
    if (!itemsByPurchase.has(key)) itemsByPurchase.set(key, []);
    itemsByPurchase.get(key).push({
      productId: item.product_id,
      productName: item.product_name,
      code: item.product_code || "",
      qty: Number(item.quantity || 0),
      purchasePrice: Number(item.purchase_price || 0),
      total: Number(item.line_total || 0)
    });
  }
  const allocatedByPurchase = new Map();
  for (const allocation of Array.isArray(allocationRows) ? allocationRows : []) {
    const key = String(allocation.purchase_id);
    allocatedByPurchase.set(key, (allocatedByPurchase.get(key) || 0) + Number(allocation.amount || 0));
  }
  return (Array.isArray(purchaseRows) ? purchaseRows : []).map(purchase => {
    const supplier = suppliersById.get(String(purchase.supplier_id));
    const paid = Number(purchase.paid || 0);
    const recordedPaid = Number((allocatedByPurchase.get(String(purchase.id)) || 0).toFixed(2));
    return {
      ...purchase,
      id: purchase.id,
      supplierId: purchase.supplier_id,
      supplier: purchase.supplier_name || supplier?.name || "Unknown supplier",
      phone: purchase.supplier_phone || supplier?.phone || "",
      address: purchase.supplier_address || supplier?.address || "",
      invoiceNo: purchase.invoice_number || "",
      date: purchase.purchase_date,
      total: Number(purchase.total || 0),
      paid,
      remaining: Number(purchase.remaining || 0),
      recordedPaid,
      paymentDetailGap: Number(Math.max(0, paid - recordedPaid).toFixed(2)),
      items: itemsByPurchase.get(String(purchase.id)) || []
    };
  });
}

export async function getCloudBranchSupplierPayments(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const [eventRows, suppliers, purchases] = await Promise.all([
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/supplier_payment_events?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    getCloudBranchSuppliers(branchId),
    getCloudBranchPurchases(branchId)
  ]);
  eventRows.sort((a, b) =>
    String(b.payment_date || "").localeCompare(String(a.payment_date || "")) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
    String(b.id || "").localeCompare(String(a.id || ""))
  );
  const eventIds = eventRows.map(event => event.id).filter(Boolean);
  const allocationRows = await fetchRowsByForeignIds({
    table: "supplier_payment_allocations", foreignKey: "payment_event_id", ids: eventIds,
    businessId: session.business_id, accessToken: session.access_token
  });
  const supplierById = new Map(suppliers.map(item => [String(item.id), item]));
  const purchaseById = new Map(purchases.map(item => [String(item.id), item]));
  const allocationsByEvent = new Map();
  for (const allocation of Array.isArray(allocationRows) ? allocationRows : []) {
    const key = String(allocation.payment_event_id);
    const purchase = purchaseById.get(String(allocation.purchase_id));
    if (!allocationsByEvent.has(key)) allocationsByEvent.set(key, []);
    allocationsByEvent.get(key).push({
      purchaseId: allocation.purchase_id,
      invoiceNo: purchase?.invoiceNo || String(allocation.purchase_id).slice(0, 8),
      amount: Number(allocation.amount || 0)
    });
  }
  return eventRows.map(event => {
    const supplier = supplierById.get(String(event.supplier_id));
    const allocations = allocationsByEvent.get(String(event.id)) || [];
    const allocatedAmount = Number(allocations.reduce((sum, item) => sum + item.amount, 0).toFixed(2));
    return {
      ...event,
      id: event.id,
      supplierId: event.supplier_id,
      supplier: event.supplier_name || supplier?.name || "Unknown supplier",
      phone: supplier?.phone || "",
      amount: Number(event.amount || 0),
      allocatedAmount,
      allocationGap: Number(Math.max(0, Number(event.amount || 0) - allocatedAmount).toFixed(2)),
      allocations,
      method: event.payment_method || "cash",
      date: event.payment_date,
      note: event.note || "",
      reference: event.reference || ""
    };
  });
}

export async function getCloudBranchSuppliers(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  if (session.offline) {
    throw new Error("Offline session mein cloud suppliers load nahi ho sakte.");
  }

  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/suppliers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));

  return rows.map(supplier => ({
    ...supplier,
    cloud_id: supplier.id,
    id: supplier.id
  })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

export async function saveCloudSupplier({ branchId, supplierId = null, payload }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Supplier save karne ke liye online cloud session aur active branch zaroori hai.");
  }
  const body = {
    name: String(payload?.name || "").trim(),
    phone: String(payload?.phone || "").trim() || null,
    company: String(payload?.company || "").trim() || null,
    address: String(payload?.address || "").trim() || null,
    notes: String(payload?.notes || "").trim() || null,
    updated_at: new Date().toISOString()
  };
  if (!body.name) throw new Error("Supplier name required hai.");

  const path = supplierId
    ? `/rest/v1/suppliers?id=eq.${encodeURIComponent(supplierId)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`
    : "/rest/v1/suppliers";
  const response = await request(path, {
    method: supplierId ? "PATCH" : "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(supplierId ? body : {
      ...body,
      business_id: session.business_id,
      branch_id: branchId
    })
  }, session.access_token);
  if (!Array.isArray(response) || !response[0]?.id) {
    throw new Error("Supplier save confirm nahi hua. Permission aur branch access check karein.");
  }
  return response[0];
}

export async function deleteCloudSupplier({ branchId, supplierId }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || !supplierId || session.offline) {
    throw new Error("Supplier remove karne ke liye online cloud session aur active branch zaroori hai.");
  }
  await request(
    `/rest/v1/suppliers?id=eq.${encodeURIComponent(supplierId)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`,
    { method: "DELETE", headers: { Prefer: "return=minimal" } },
    session.access_token
  );
  return true;
}

// Cloud inventory APIs. Product stock is changed only through the audited RPC.
export async function getCloudBranchInventory(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur active branch inventory load karne ke liye zaroori hai.");
  }
  const business = encodeURIComponent(session.business_id);
  const branch = encodeURIComponent(branchId);
  const [productRows, categoryRows, movementRows] = await Promise.all([
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/products?select=*&business_id=eq.${business}&branch_id=eq.${branch}&is_active=eq.true&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/product_categories?select=id,name,created_at&business_id=eq.${business}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    )),
    fetchAllPages(({ offset, limit }) => request(
      `/rest/v1/stock_movements?select=*&business_id=eq.${business}&branch_id=eq.${branch}&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
      {},
      session.access_token
    ))
  ]);
  const categoriesByName = categoryRows.slice().sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const categoryById = new Map(categoriesByName.map(row => [String(row.id), row.name]));
  const products = productRows.map(row => ({
    ...row,
    cloud_id: row.id,
    category: categoryById.get(String(row.category_id)) || "",
    purchase: Number(row.purchase_price || 0),
    sale: Number(row.sale_price || 0),
    quantity: Number(row.quantity || 0),
    minimumStock: Number(row.minimum_stock ?? 5)
  })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const stockMovements = movementRows.slice().reverse().map(row => ({
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    productCode: row.product_code || "",
    movementType: row.movement_type,
    previousQuantity: Number(row.previous_quantity),
    quantityChange: Number(row.quantity_change),
    newQuantity: Number(row.new_quantity),
    reason: row.reason,
    createdAt: row.created_at
  }));
  return {
    products,
    categories: categoriesByName.map(row => row.name),
    categoryRows: categoriesByName,
    stockMovements
  };
}

export async function saveCloudInventoryProduct({ branchId, product }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Product save karne ke liye online cloud session aur active branch zaroori hai.");
  }
  const categories = await request(
    `/rest/v1/product_categories?select=id,name&business_id=eq.${encodeURIComponent(session.business_id)}&name=eq.${encodeURIComponent(String(product?.category || ""))}&limit=1`,
    {}, session.access_token
  );
  if (!Array.isArray(categories) || !categories[0]?.id) {
    throw new Error("Selected category cloud database mein nahi mili. Inventory refresh karein.");
  }
  const payload = {
    p_business_id: session.business_id,
    p_branch_id: branchId,
    p_product_id: product.id,
    p_name: String(product.name || "").trim(),
    p_code: String(product.code || "").trim(),
    p_barcode: String(product.barcode || "").trim() || null,
    p_sku: String(product.sku || "").trim() || null,
    p_category_id: categories[0].id,
    p_purchase_price: Number(product.purchase || 0),
    p_sale_price: Number(product.sale || 0),
    p_minimum_stock: Number(product.minimumStock ?? 5),
    p_opening_quantity: Number(product.quantity || 0)
  };
  const result = await request("/rest/v1/rpc/save_inventory_product", {
    method: "POST",
    body: JSON.stringify(payload)
  }, session.access_token);
  if (!result?.success || !result?.product?.id) {
    throw new Error("Cloud product save confirm nahi ho saka.");
  }
  return result.product;
}

export async function adjustCloudInventoryStock({ branchId, productId, expectedQuantity, newQuantity, reason, movementType, idempotencyKey }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Stock update ke liye online cloud session aur active branch zaroori hai.");
  }
  const result = await request("/rest/v1/rpc/adjust_inventory_stock", {
    method: "POST",
    body: JSON.stringify({
      target_business_id: session.business_id,
      target_branch_id: branchId,
      target_product_id: productId,
      target_expected_quantity: Number(expectedQuantity),
      target_new_quantity: Number(newQuantity),
      target_reason: String(reason || "").trim(),
      target_movement_type: movementType,
      target_idempotency_key: idempotencyKey
    })
  }, session.access_token);
  if (!result?.success || !result?.movement_id) {
    throw new Error("Cloud stock adjustment confirm nahi ho saki.");
  }
  return result;
}

export async function archiveCloudInventoryProduct({ branchId, productId }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || !productId || session.offline) {
    throw new Error("Product archive karne ke liye online cloud session aur active branch zaroori hai.");
  }
  const result = await request("/rest/v1/rpc/archive_inventory_product", {
    method: "POST",
    body: JSON.stringify({
      p_business_id: session.business_id,
      p_branch_id: branchId,
      p_product_id: productId
    })
  }, session.access_token);
  if (!result?.success) throw new Error("Product archive confirm nahi hua.");
  return true;
}

export async function saveCloudInventoryCategory({ name, oldName = "" }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Category update ke liye online cloud session zaroori hai.");
  }
  const cleanName = String(name || "").trim();
  if (!cleanName || cleanName.length > 100) throw new Error("Category name 1 se 100 characters ka hona chahiye.");
  const business = encodeURIComponent(session.business_id);
  const existing = await request(
    `/rest/v1/product_categories?select=id,name&business_id=eq.${business}&name=eq.${encodeURIComponent(cleanName)}&limit=1`,
    {}, session.access_token
  );
  if (Array.isArray(existing) && existing.length && existing[0].name.toLowerCase() !== String(oldName).toLowerCase()) {
    throw new Error("Ye category pehle se maujood hai.");
  }
  if (oldName) {
    const oldRows = await request(
      `/rest/v1/product_categories?select=id&business_id=eq.${business}&name=eq.${encodeURIComponent(String(oldName))}&limit=1`,
      {}, session.access_token
    );
    if (!Array.isArray(oldRows) || !oldRows[0]?.id) throw new Error("Purani category cloud database mein nahi mili.");
    const rows = await request(
      `/rest/v1/product_categories?id=eq.${encodeURIComponent(oldRows[0].id)}&business_id=eq.${business}`,
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ name: cleanName }) },
      session.access_token
    );
    if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Category rename save nahi hui.");
    return rows[0];
  }
  const rows = await request("/rest/v1/product_categories", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ business_id: session.business_id, name: cleanName })
  }, session.access_token);
  if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Category save nahi hui.");
  return rows[0];
}

export async function deleteCloudInventoryCategory(name) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Category delete ke liye online cloud session zaroori hai.");
  }
  const business = encodeURIComponent(session.business_id);
  const rows = await request(
    `/rest/v1/product_categories?select=id&business_id=eq.${business}&name=eq.${encodeURIComponent(String(name || ""))}&limit=1`,
    {}, session.access_token
  );
  if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Category cloud database mein nahi mili.");
  const products = await request(
    `/rest/v1/products?select=id&business_id=eq.${business}&category_id=eq.${encodeURIComponent(rows[0].id)}&limit=1`,
    {}, session.access_token
  );
  if (Array.isArray(products) && products.length) throw new Error("Is category mein products hain. Pehle products ki category change karein.");
  await request(
    `/rest/v1/product_categories?id=eq.${encodeURIComponent(rows[0].id)}&business_id=eq.${business}`,
    { method: "DELETE", headers: { Prefer: "return=minimal" } },
    session.access_token
  );
  return true;
}





// Support tickets are business-scoped for submitters and platform-admin-only for
// cross-business administration. PostgreSQL RLS is the final authorization layer.
export async function createSupportTicket({ name, contact, subject, message }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.user?.id || !session?.business_id || session.offline) {
    throw new Error("Support ticket submit karne ke liye online business login zaroori hai.");
  }
  const payload = {
    business_id: session.business_id,
    created_by: session.user.id,
    requester_name: String(name || "").trim(),
    requester_contact: String(contact || "").trim(),
    subject: String(subject || "General inquiry").trim() || "General inquiry",
    message: String(message || "").trim()
  };
  if (!payload.requester_name || payload.requester_name.length > 120) throw new Error("Name 1 se 120 characters ka hona chahiye.");
  if (payload.requester_contact.length < 3 || payload.requester_contact.length > 160) throw new Error("Phone/email 3 se 160 characters ka hona chahiye.");
  if (!payload.subject || payload.subject.length > 160) throw new Error("Subject 1 se 160 characters ka hona chahiye.");
  if (!payload.message || payload.message.length > 5000) throw new Error("Message 1 se 5000 characters ka hona chahiye.");

  const rows = await request("/rest/v1/support_tickets", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(payload)
  }, session.access_token);
  if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Support ticket database mein save confirm nahi hui.");
  return rows[0];
}

export async function getMySupportTickets() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.user?.id || !session?.business_id || session.offline) {
    throw new Error("Apni support tickets dekhne ke liye online login zaroori hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/support_tickets?select=id,subject,message,status,admin_reply,created_at,updated_at&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.reverse();
}

export async function getPlatformSupportTickets() {
  const session = getCurrentSession();
  if (!session?.access_token || session.offline || session.platform_admin !== true) {
    throw new Error("Support Inbox sirf verified platform admin ke liye available hai.");
  }
  const rows = await fetchAllPages(({ offset, limit }) => request(
    `/rest/v1/support_tickets?select=id,business_id,created_by,requester_name,requester_contact,subject,message,status,admin_reply,created_at,updated_at&order=created_at.asc,id.asc&limit=${limit}&offset=${offset}`,
    {},
    session.access_token
  ));
  return rows.reverse();
}

export async function updatePlatformSupportTicket({ ticketId, status, adminNote }) {
  const session = getCurrentSession();
  if (!session?.access_token || session.offline || session.platform_admin !== true) {
    throw new Error("Support ticket update sirf verified platform admin kar sakta hai.");
  }
  if (!ticketId) throw new Error("Ticket ID missing hai.");
  if (!["open", "in_progress", "resolved"].includes(status)) throw new Error("Ticket status durust nahi.");
  const note = String(adminNote || "").trim();
  if (note.length > 5000) throw new Error("Admin note 5000 characters se zyada nahi ho sakta.");
  const rows = await request(
    `/rest/v1/support_tickets?id=eq.${encodeURIComponent(ticketId)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status, admin_reply: note || null, updated_at: new Date().toISOString() })
    },
    session.access_token
  );
  if (!Array.isArray(rows) || !rows[0]?.id) throw new Error("Ticket update nahi hui. Platform admin permission check karein.");
  return rows[0];
}


export async function askBusinessAgent({ message, branchId, context = {} }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("AI Agent ke liye online Supabase login zaroori hai.");
  }
  const cleanMessage = String(message || "").trim();
  const cleanBranchId = String(branchId || "").trim();
  if (!cleanMessage || cleanMessage.length > 1200) {
    throw new Error("Sawal 1,200 characters se chhota hona chahiye.");
  }
  if (!cleanBranchId) throw new Error("Active branch select nahi hui.");
  return request(
    "/functions/v1/business-agent",
    {
      method: "POST",
      body: JSON.stringify({
        message: cleanMessage,
        branch_id: cleanBranchId,
        context
      })
    },
    session.access_token
  );
}
