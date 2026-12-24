import { normalizeBranchPermissions } from "./permissionUtils.js";
import { validateCloudTransactionInput } from "./cloudTransactionUtils.js";
import { resolveAuthorizedMembership } from "./membershipUtils.js";


/**
 * Al Syed Business Suite
 * Supabase Authentication and Business Access
 */

const SUPABASE_URL =
  "https://aislofgcolnmkredddab.supabase.co";

const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFpc2xvZmdjb2xubWtyZWRkZGFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0MTU2MTUsImV4cCI6MjExMjk5MTYxNX0.Cl-54jmVkng11lUvhQ6eFkxH3XKK2JkqVmUwtq1fEGo";

const SESSION_KEY = "alsyed_suite_supabase_session";
const LEGACY_SESSION_KEY = "alsyed_suite_session";

function saveSession(session) {
  if (session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

async function request(path, options = {}, token = null) {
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

  const raw = await response.text();
  let body = null;

  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      body = { message: raw };
    }
  }

  if (!response.ok) {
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

async function getAuthorizedMembership(userId, accessToken) {
  const userFilter = encodeURIComponent(userId);

  const [businessRows, groupRows] = await Promise.all([
    request(
      `/rest/v1/business_members?select=business_id,role&user_id=eq.${userFilter}&limit=2`,
      {},
      accessToken
    ),
    request(
      `/rest/v1/business_group_members?select=group_id,role&user_id=eq.${userFilter}&limit=2`,
      {},
      accessToken
    )
  ]);

  // Branch staff are business members, but deliberately are not group managers.
  // Their login is valid only while they have an active assignment to an active branch.
  if (
    Array.isArray(businessRows) &&
    businessRows.length === 1 &&
    businessRows[0]?.role === "staff" &&
    Array.isArray(groupRows) &&
    groupRows.length === 0
  ) {
    const businessRowsById = await request(
      `/rest/v1/businesses?select=id,name,group_id&id=eq.${encodeURIComponent(businessRows[0].business_id)}&limit=1`,
      {},
      accessToken
    );
    const business = businessRowsById?.[0];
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

  const resolved = resolveAuthorizedMembership({
    userId,
    businessRows,
    groupRows
  });

  const businessRowsById = await request(
    `/rest/v1/businesses?select=id,name,group_id&id=eq.${encodeURIComponent(resolved.businessId)}&limit=1`,
    {},
    accessToken
  );

  const business = businessRowsById?.[0];
  const profile = resolveAuthorizedMembership({
    userId,
    businessRows,
    groupRows,
    business
  });

  return {
    id: userId,
    role: profile.role,
    business_id: profile.business_id,
    business_name: profile.business_name,
    group_id: profile.group_id,
    business_role: profile.business_role,
    group_role: profile.group_role
  };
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

  saveSession(session);
  localStorage.removeItem(LEGACY_SESSION_KEY);
  localStorage.removeItem("alsyed_suite_users");

  return session;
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

    saveSession(restored);
    return restored;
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

  return request(
    `/rest/v1/cash_register_transactions?select=*&business_id=eq.${encodeURIComponent(session.business_id)}${branchId ? `&branch_id=eq.${encodeURIComponent(branchId)}` : ""}&order=created_at.desc&limit=500`,
    {},
    session.access_token
  );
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

  const rows = await request(
    `/rest/v1/products?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&is_active=eq.true&order=name.asc`,
    {},
    session.access_token
  );

  return (Array.isArray(rows) ? rows : []).map(product => ({
    ...product,
    purchase: Number(product.purchase_price || 0),
    sale: Number(product.sale_price || 0),
    quantity: Number(product.quantity || 0),
    code: product.code || "",
    barcode: product.barcode || "",
    sku: product.sku || "",
    cloud_id: product.id,
    id: product.id
  }));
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

  const rows = await request(
    `/rest/v1/stock_transfers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&order=created_at.desc&limit=500`,
    {},
    session.access_token
  );
  return (Array.isArray(rows) ? rows : []).map(row => ({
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

  const rows = await request(
    `/rest/v1/customers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=name.asc`,
    {},
    session.access_token
  );

  return (Array.isArray(rows) ? rows : []).map(customer => ({
    ...customer,
    cloud_id: customer.id,
    id: customer.id,
    membership: customer.membership || "Basic"
  }));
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
  const rows = await request(
    `/rest/v1/vouchers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=code.asc`,
    {},
    session.access_token
  );
  return (Array.isArray(rows) ? rows : []).map(voucher => ({
    ...voucher,
    type: voucher.discount_type,
    value: Number(voucher.discount_value),
    minPurchase: Number(voucher.min_purchase || 0),
    maxUses: voucher.max_uses,
    usedCount: Number(voucher.used_count || 0),
    expiresOn: voucher.expires_on,
    active: voucher.is_active
  }));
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
  const rows = await request(
    `/rest/v1/sales?select=*,sale_items(*)&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=sale_date.desc&limit=1000`,
    {},
    session.access_token
  );
  const saleIds = (Array.isArray(rows) ? rows : []).map(sale => sale.id);
  const [paymentRows, creditTransactionRows] = saleIds.length
    ? await Promise.all([
        request(
          `/rest/v1/sale_payments?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&sale_id=in.(${saleIds.map(encodeURIComponent).join(",")})&entry_type=eq.receipt&order=created_at.asc&limit=5000`,
          {},
          session.access_token
        ),
        request(
          `/rest/v1/customer_store_credit_transactions?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&sale_id=in.(${saleIds.map(encodeURIComponent).join(",")})&transaction_type=eq.redeem&order=created_at.asc&limit=5000`,
          {},
          session.access_token
        )
      ])
    : [[], []];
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
    items: (sale.sale_items || []).map(item => ({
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
  const rows = await request(
    `/rest/v1/sales_returns?select=*,sales_return_items(*)&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.desc&limit=2000`,
    {},
    session.access_token
  );
  return (Array.isArray(rows) ? rows : []).map(row => ({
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
    items: (row.sales_return_items || []).map(item => ({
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
  const rows = await request(
    `/rest/v1/sales_exchanges?select=*,sales_exchange_items(*)&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.desc&limit=2000`,
    {},
    session.access_token
  );
  return (Array.isArray(rows) ? rows : []).map(row => ({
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
    items: (row.sales_exchange_items || []).map(item => ({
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
    request(
      `/rest/v1/customer_store_credits?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.desc&limit=2000`,
      {},
      session.access_token
    ),
    request(
      `/rest/v1/customer_store_credit_transactions?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=created_at.desc&limit=5000`,
      {},
      session.access_token
    )
  ]);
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