import { validateCloudTransactionInput } from "./cloudTransactionUtils.js";
import { resolveAuthorizedMembership } from "./membershipUtils.js";
import { normalizeModulePermissions } from "./permissionUtils.js";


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

  // x-client-info is an existing Supabase/PostgREST CORS-allowed header.
  // Carry the short-lived server-issued device session without adding a custom header.
  if ((path.startsWith("/rest/v1/") || path.startsWith("/functions/v1/")) && token) {
    const savedSession = getCurrentSession();
    if (
      savedSession?.access_token === token &&
      savedSession?.device_session_token
    ) {
      headers.set(
        "x-client-info",
        "AlSyedBusinessSuite;device-session=" + savedSession.device_session_token
      );
    }
  }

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

  const isPlatformAdmin = auth.user.app_metadata?.platform_admin === true;
  let profile;
  try {
    profile = await getAuthorizedMembership(
      auth.user.id,
      auth.access_token
    );
  } catch (error) {
    // A trusted platform administrator may be a platform-only account with no
    // tenant membership. Do not require a shop or consume a shop device license.
    if (!isPlatformAdmin) throw error;
    profile = {
      id: auth.user.id,
      role: "platform_admin",
      business_id: null,
      business_name: "",
      group_id: null,
      business_role: null,
      group_role: null
    };
  }

  const session = {
    access_token: auth.access_token,
    refresh_token: auth.refresh_token,
    expires_at: Date.now() + Number(auth.expires_in || 3600) * 1000,
    token_type: auth.token_type || "bearer",
    user: {
      id: auth.user.id,
      email: auth.user.email || null,
      app_metadata: auth.user.app_metadata || {}
    },
    email: auth.user.email || null,
    is_platform_admin: isPlatformAdmin,
    ...profile
  };

  const activatedSession = isPlatformAdmin && !profile.business_id
    ? {
        ...session,
        device_activation_status: "platform_admin",
        device_activation_error: null,
        device_session_token: null,
        device_session_expires_at: null
      }
    : await establishBusinessDeviceSession(session);
  if (isPlatformAdmin && !profile.business_id) saveSession(activatedSession);
  localStorage.removeItem(LEGACY_SESSION_KEY);
  localStorage.removeItem("alsyed_suite_users");

  return activatedSession;
}

export async function signUpBusinessOwner({ name, businessName, email, password }) {
  const cleanName = String(name || "").trim();
  const cleanBusinessName = String(businessName || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();

  if (cleanName.length < 2) throw new Error("Owner name kam az kam 2 characters ka hona chahiye.");
  if (cleanBusinessName.length < 2 || cleanBusinessName.length > 120) {
    throw new Error("Business name 2 se 120 characters ke darmiyan hona chahiye.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Email address durust enter karein.");
  }
  if (String(password || "").length < 8) {
    throw new Error("Password kam az kam 8 characters ka hona chahiye.");
  }

  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const auth = await request(
    `/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: "POST",
      body: JSON.stringify({
        email: cleanEmail,
        password,
        data: {
          full_name: cleanName,
          business_name: cleanBusinessName,
          group_name: "Al Syed Group",
          onboarding_type: "business_owner"
        }
      })
    }
  );

  if (auth?.access_token && auth?.user?.id) {
    const session = await completeSession(auth);
    return { session, message: "Account aur business setup ho gaya." };
  }

  return {
    session: null,
    message: "Account aur business setup ho gaya. Apne email ka confirmation link open karein; confirmation ke baad isi email aur password se login karein."
  };
}


export function consumeAuthActionFromUrl() {
  if (typeof window === "undefined" || !window.location.hash) return null;
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const type = params.get("type");
  const accessToken = params.get("access_token");
  if (!["invite", "recovery", "signup"].includes(type) || !accessToken) return null;

  const action = {
    type,
    accessToken,
    refreshToken: params.get("refresh_token") || "",
    expiresIn: Number(params.get("expires_in") || 3600)
  };
  window.history.replaceState(
    window.history.state,
    document.title,
    window.location.pathname + window.location.search
  );
  return action;
}

export async function completeAuthRedirect(action) {
  if (!action?.accessToken || action.type !== "signup") {
    throw new Error("Email confirmation session valid nahi hai.");
  }
  const authUser = await request("/auth/v1/user", { method: "GET" }, action.accessToken);
  if (!authUser?.id || !authUser?.email || !action.refreshToken) {
    throw new Error("Email confirmation complete nahi hui. Dobara email link open karein.");
  }
  return completeSession({
    access_token: action.accessToken,
    refresh_token: action.refreshToken,
    expires_in: action.expiresIn,
    token_type: "bearer",
    user: {
      id: authUser.id,
      email: authUser.email,
      app_metadata: authUser.app_metadata || {}
    }
  });
}

export async function setPasswordFromAuthAction(action, password) {
  if (!action?.accessToken || !["invite", "recovery"].includes(action.type)) {
    throw new Error("Password setup link valid nahi hai ya expire ho chuka hai.");
  }
  if (String(password || "").length < 8) {
    throw new Error("Password kam az kam 8 characters ka hona chahiye.");
  }
  const authUser = await request("/auth/v1/user", { method: "GET" }, action.accessToken);
  if (!authUser?.email) throw new Error("Invitation account verify nahi ho saka.");
  await request(
    "/auth/v1/user",
    {
      method: "PUT",
      body: JSON.stringify({
        password,
        data: { manual_shop_setup_completed: true }
      })
    },
    action.accessToken
  );
  return signInWithEmail(authUser.email, password);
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
    (!saved?.business_id && saved?.is_platform_admin !== true)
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
    const isPlatformAdmin = auth.app_metadata?.platform_admin === true;
    let profile;
    try {
      profile = await getAuthorizedMembership(auth.id, saved.access_token);
    } catch (error) {
      if (!isPlatformAdmin) throw error;
      profile = {
        id: auth.id,
        role: "platform_admin",
        business_id: null,
        business_name: "",
        group_id: null,
        business_role: null,
        group_role: null
      };
    }

    const restored = {
      ...saved,
      ...profile,
      user: {
        id: auth.id,
        email: auth.email || null,
        app_metadata: auth.app_metadata || {}
      },
      email: auth.email || null,
      is_platform_admin: isPlatformAdmin,
      offline: false,
      session_status: "online"
    };

    if (isPlatformAdmin && !profile.business_id) {
      const platformSession = {
        ...restored,
        device_activation_status: "platform_admin",
        device_activation_error: null,
        device_session_token: null,
        device_session_expires_at: null
      };
      saveSession(platformSession);
      return platformSession;
    }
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

  if (saved?.access_token && saved?.business_id && saved?.device_session_token) {
    try {
      await request(
        "/rest/v1/rpc/revoke_business_device_session",
        {
          method: "POST",
          body: JSON.stringify({ p_business_id: saved.business_id })
        },
        saved.access_token
      );
    } catch (error) {
      // Local sign-out must still complete if the network is unavailable.
      console.warn("Device session revocation failed; server expiry remains the fallback.", error);
    }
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

async function issueBusinessDeviceSession(session) {
  const deviceId = getOrCreateBusinessDeviceId(session.business_id);
  const result = await request(
    "/rest/v1/rpc/create_business_device_session",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_device_id: deviceId
      })
    },
    session.access_token
  );

  if (result?.legacy === true) {
    return {
      ...session,
      device_activation_status: "legacy",
      device_activation_error: null,
      device_session_token: null,
      device_session_expires_at: null
    };
  }

  if (!result?.success || !result?.session_token || !result?.expires_at) {
    throw new Error("Server device session issue nahi kar saka.");
  }

  return {
    ...session,
    device_activation_status: "active",
    device_activation_error: null,
    device_session_token: result.session_token,
    device_session_expires_at: result.expires_at
  };
}

async function establishBusinessDeviceSession(session) {
  saveSession(session);
  try {
    const activation = await activateBusinessDevice();
    if (activation?.legacy === true || activation?.licensed === false) {
      const legacy = {
        ...session,
        device_activation_status: "legacy",
        device_activation_error: null,
        device_session_token: null,
        device_session_expires_at: null
      };
      saveSession(legacy);
      return legacy;
    }

    const updated = await issueBusinessDeviceSession(session);
    saveSession(updated);
    return updated;
  } catch (error) {
    // Keep the authenticated owner session so they can renew the plan or free a device slot.
    // App access is restricted until this device successfully activates and receives a session.
    const updated = {
      ...session,
      device_activation_status: "blocked",
      device_activation_error: String(error?.message || "Device activation required."),
      device_session_token: null,
      device_session_expires_at: null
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

export async function refreshBusinessDeviceActivation() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) return null;

  // Businesses grandfathered before subscription/device licensing do not have
  // activation rows; preserve their existing access path.
  if (session.device_activation_status === "legacy") return session;

  const deviceId = getOrCreateBusinessDeviceId(session.business_id);
  const rows = await request(
    "/rest/v1/business_device_activations?select=device_id,is_active&business_id=eq." +
      encodeURIComponent(session.business_id) + "&device_id=eq." +
      encodeURIComponent(deviceId) + "&limit=1",
    {},
    session.access_token
  );
  const isActive = Array.isArray(rows) && rows.length === 1 && rows[0]?.is_active === true;
  if (!isActive) {
    const blocked = {
      ...session,
      device_activation_status: "blocked",
      device_activation_error: "Is device ki license deactivate ho chuki hai. Owner/admin se dobara activation karwayein.",
      device_session_token: null,
      device_session_expires_at: null
    };
    saveSession(blocked);
    return blocked;
  }

  const tokenValid = session.device_session_token
    ? await request(
        "/rest/v1/rpc/validate_business_device_session",
        {
          method: "POST",
          body: JSON.stringify({ p_business_id: session.business_id })
        },
        session.access_token
      )
    : false;
  const expiresAt = Date.parse(session.device_session_expires_at || "");
  if (
    tokenValid === true &&
    Number.isFinite(expiresAt) &&
    expiresAt > Date.now() + 120_000
  ) {
    const active = {
      ...session,
      device_activation_status: "active",
      device_activation_error: null
    };
    saveSession(active);
    return active;
  }

  const refreshed = await issueBusinessDeviceSession(session);
  saveSession(refreshed);
  return refreshed;
}

export async function getBusinessDevices() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Device list dekhne ke liye online login zaroori hai.");
  }
  return request(
    "/rest/v1/business_device_activations?select=device_id,device_name,activated_at,last_seen_at,is_active&business_id=eq." +
      encodeURIComponent(session.business_id) + "&order=activated_at.desc",
    {},
    session.access_token
  );
}

export async function deactivateBusinessDevice(deviceId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Device deactivate karne ke liye online login zaroori hai.");
  }
  const result = await request("/rest/v1/rpc/deactivate_business_device", {
    method: "POST",
    body: JSON.stringify({
      p_business_id: session.business_id,
      p_device_id: deviceId
    })
  }, session.access_token);
  if (!result?.success) throw new Error("Device deactivate confirm nahi hua.");
  return result;
}


function mapCloudBusinessSettings(row) {
  if (!row) return null;
  return {
    businessName: row.business_name || "",
    phone: row.phone ?? "",
    address: row.address ?? "",
    currency: row.currency || "PKR",
    dateFormat: row.date_format || "DD/MM/YYYY",
    invoiceFooter: row.invoice_footer ?? null,
    receiptMessage: row.receipt_message ?? null
  };
}


export async function getDailyWhatsAppReportSettings() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Daily WhatsApp report settings ke liye online login zaroori hai.");
  }
  if (!["admin", "owner"].includes(String(session.business_role || "").toLowerCase())) return null;
  const rows = await request(
    `/rest/v1/whatsapp_daily_report_settings?select=business_id,recipient_phone,enabled,send_time,timezone&business_id=eq.${encodeURIComponent(session.business_id)}&limit=1`,
    {}, session.access_token
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  return row ? {
    recipientPhone: row.recipient_phone || "",
    enabled: row.enabled === true,
    sendTime: String(row.send_time || "21:00").slice(0, 5),
    timezone: row.timezone || "Asia/Karachi"
  } : { recipientPhone: "", enabled: false, sendTime: "21:00", timezone: "Asia/Karachi" };
}

export async function saveDailyWhatsAppReportSettings(settings) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Daily WhatsApp report settings save karne ke liye online login zaroori hai.");
  }
  if (!["admin", "owner"].includes(String(session.business_role || "").toLowerCase())) {
    throw new Error("Daily WhatsApp report sirf business admin configure kar sakta hai.");
  }
  let recipientPhone = String(settings?.recipientPhone || "").replace(/\\D/g, "");
  if (recipientPhone.startsWith("00")) recipientPhone = recipientPhone.slice(2);
  if (recipientPhone.startsWith("0")) recipientPhone = "92" + recipientPhone.slice(1);
  else if (recipientPhone.length === 10 && recipientPhone.startsWith("3")) recipientPhone = "92" + recipientPhone;
  if (!/^\\d{8,15}$/.test(recipientPhone)) throw new Error("Valid WhatsApp number enter karein, misal: 923001234567.");
  const sendTime = String(settings?.sendTime || "").trim();
  if (!/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(sendTime)) throw new Error("Daily report ka send time durust select karein.");
  const rows = await request("/rest/v1/whatsapp_daily_report_settings?on_conflict=business_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify({
      business_id: session.business_id,
      recipient_phone: recipientPhone,
      enabled: settings?.enabled === true,
      send_time: sendTime + ":00",
      timezone: "Asia/Karachi",
      updated_at: new Date().toISOString()
    })
  }, session.access_token);
  return Array.isArray(rows) ? rows[0] : null;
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
    phone: "",
    address: "",
    currency: "PKR",
    dateFormat: "DD/MM/YYYY",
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
  if (session.role !== "admin") {
    throw new Error("Cloud backup sirf business admin download kar sakta hai.");
  }

  const data = {};
  let totalRecords = 0;
  const pageSize = 500;
  const maxPagesPerTable = 100;
  const maxTotalRecords = 100000;

  for (const config of CLOUD_BACKUP_TABLES) {
    const filterValue = session.business_id;
    const rows = [];
    for (let page = 0; page < maxPagesPerTable; page += 1) {
      const offset = page * pageSize;
      const path = config.rpc
        ? `/rest/v1/rpc/${config.rpc}`
        : `/rest/v1/${config.table}?select=*&${config.filter}=eq.${encodeURIComponent(filterValue)}&order=${config.order}&limit=${pageSize}&offset=${offset}`;
      const options = config.rpc
        ? {
            method: "POST",
            body: JSON.stringify({
              p_business_id: filterValue,
              p_limit: pageSize,
              p_offset: offset
            })
          }
        : {};
      const result = await request(path, options, session.access_token);
      if (!Array.isArray(result)) {
        throw new Error(`Cloud backup table ${config.table} se valid records nahi mile.`);
      }
      rows.push(...result);
      totalRecords += result.length;
      if (totalRecords > maxTotalRecords) {
        throw new Error("Cloud backup mein 100,000 se zyada records hain. Isay chhote business exports mein divide karna hoga.");
      }
      if (result.length < pageSize) break;
      if (page === maxPagesPerTable - 1) {
        throw new Error(`Cloud backup table ${config.table} 50,000 records se bari hai; export safely complete nahi ho saka.`);
      }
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


export async function getBusinessSubscriptionPayments() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Payment history ke liye online login zaroori hai.");
  }
  return request(
    "/rest/v1/business_subscription_payments?select=id,requested_plan,amount,currency,payment_method,payment_reference,payer_note,status,admin_note,created_at,reviewed_at&business_id=eq." +
      encodeURIComponent(session.business_id) + "&order=created_at.desc&limit=50",
    {},
    session.access_token
  );
}

export async function submitBusinessSubscriptionPayment({
  requestedPlan, amount, paymentMethod, paymentReference, payerNote = ""
}) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Payment request ke liye online login zaroori hai.");
  }
  const value = Number(amount);
  const reference = String(paymentReference || "").trim();
  const note = String(payerNote || "").trim();
  if (!["basic", "pro"].includes(requestedPlan)) throw new Error("Valid subscription plan select karein.");
  if (!Number.isFinite(value) || value <= 0 || value > 999999999999) throw new Error("Valid payment amount enter karein.");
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

export async function getBusinessSubscription() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    return null;
  }

  const rows = await request(
    `/rest/v1/business_subscriptions?select=plan_code,status,trial_started_at,trial_ends_at,current_period_starts_at,current_period_ends_at,max_devices&business_id=eq.${encodeURIComponent(session.business_id)}&limit=1`,
    {},
    session.access_token
  );
  return Array.isArray(rows) ? (rows[0] || null) : null;
}

async function callPlatformAdmin(action, payload = {}) {
  const session = getCurrentSession();
  if (!session?.access_token || session.offline) {
    throw new Error("Super Admin action ke liye online login zaroori hai.");
  }
  if (session.is_platform_admin !== true) {
    throw new Error("Is action ke liye trusted Super Admin access zaroori hai.");
  }
  return request(
    "/functions/v1/admin-shop-management",
    {
      method: "POST",
      body: JSON.stringify({ action, ...payload })
    },
    session.access_token
  );
}

export async function getPlatformAdminShops() {
  const result = await callPlatformAdmin("list");
  return Array.isArray(result?.shops) ? result.shops : [];
}

export async function reviewPlatformSubscriptionPayment(payload) {
  const session = getCurrentSession();
  if (!session?.access_token || session.offline || session.is_platform_admin !== true) {
    throw new Error("Online Super Admin login zaroori hai.");
  }
  if (!payload?.paymentId || !["approved", "rejected"].includes(payload.decision)) {
    throw new Error("Payment review request incomplete hai.");
  }
  return request(
    "/functions/v1/review-subscription-payment",
    {
      method: "POST",
      body: JSON.stringify({
        payment_id: payload.paymentId,
        decision: payload.decision,
        admin_note: payload.adminNote || null,
        verified_amount: payload.decision === "approved" ? Number(payload.verifiedAmount) : null,
        period_days: payload.decision === "approved" ? Number(payload.periodDays) : null,
        max_devices: payload.decision === "approved" ? Number(payload.maxDevices) : null
      })
    },
    session.access_token
  );
}

export async function registerShopManually(payload) {
  if (!payload?.requestId) throw new Error("Registration request ID missing hai.");
  const result = await callPlatformAdmin("manual_register", {
    request_id: payload.requestId,
    shop_name: payload.shopName,
    owner_name: payload.ownerName,
    email: payload.email,
    mobile: payload.mobile,
    address: payload.address,
    plan_code: payload.planCode,
    period_days: Number(payload.periodDays),
    payment_method: payload.paymentMethod,
    amount_received: Number(payload.amountReceived),
    payment_reference: payload.paymentReference,
    registration_notes: payload.registrationNotes || ""
  });
  if (!result?.success || !result?.business_id || !result?.payment_id) {
    throw new Error("Manual shop registration confirm nahi hui.");
  }
  return result;
}

export async function managePlatformShop(payload) {
  if (!payload?.requestId || !payload?.businessId || !payload?.operation) {
    throw new Error("Shop management request incomplete hai.");
  }
  if (payload.operation === "resend_invitation") {
    return callPlatformAdmin("resend_invitation", {
      request_id: payload.requestId,
      business_id: payload.businessId
    });
  }
  return callPlatformAdmin("manage_shop", {
    request_id: payload.requestId,
    business_id: payload.businessId,
    operation: payload.operation,
    plan_code: payload.planCode ?? null,
    period_days: payload.periodDays == null ? null : Number(payload.periodDays),
    max_devices: payload.maxDevices == null ? null : Number(payload.maxDevices),
    amount: payload.amount == null ? null : Number(payload.amount),
    payment_method: payload.paymentMethod ?? null,
    payment_reference: payload.paymentReference ?? null,
    note: payload.note ?? null
  });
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

export async function createCashRegisterRequest({ transactionType, amount, reason, notes, branchId, idempotencyKey = createCloudIdempotencyKey() }) {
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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(idempotencyKey || ""))) {
    throw new Error("Cash request retry key durust nahi.");
  }

  const result = await request(
    "/rest/v1/rpc/create_cash_register_request",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: branchId,
        p_idempotency_key: idempotencyKey,
        p_transaction_type: transactionType,
        p_amount: Math.round(value * 100) / 100,
        p_reason: cleanReason,
        p_notes: cleanNotes || null
      })
    },
    session.access_token
  );
  if (!result?.success || !result.request_id
      || !["pending", "approved", "rejected"].includes(result.status)
      || typeof result.replayed !== "boolean") {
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
  if (!result?.success || result.request_id !== id || result.status !== status
      || (status === "approved" && !result.ledger_entry_id)) {
    throw new Error("Cash request review confirm nahi ho saki ya approved ledger entry missing hai.");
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

  if (!Array.isArray(rows) || rows.length !== 1 || !rows[0]?.id) {
    throw new Error("Branch create confirm nahi hui. Business admin permission check karein.");
  }
  return rows[0];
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

export async function getMyBranchMembership(branchId) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !session?.user?.id || !branchId || session.offline) {
    return null;
  }
  const rows = await request(
    `/rest/v1/branch_memberships?select=business_id,branch_id,user_id,role,permissions,is_active&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&user_id=eq.${encodeURIComponent(session.user.id)}&is_active=eq.true&limit=1`,
    {},
    session.access_token
  );
  return Array.isArray(rows) ? (rows[0] || null) : null;
}

export async function saveBranchMembership({ branchId, userId, role = "staff", permissions = {}, isActive = true }) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Login session ya business access nahi mila.");
  }
  if (session.role !== "admin") {
    throw new Error("Sirf business admin staff permissions update kar sakta hai.");
  }
  if (!branchId || !userId) throw new Error("Branch aur existing staff user ID zaroori hain.");
  if (!["admin", "manager", "staff"].includes(role)) {
    throw new Error("Staff role durust nahi.");
  }
  const normalizedPermissions = normalizeModulePermissions(permissions);
  const result = await request("/rest/v1/rpc/update_branch_staff_membership", {
    method: "POST",
    body: JSON.stringify({
      p_business_id: session.business_id,
      p_branch_id: branchId,
      p_user_id: userId,
      p_role: role,
      p_permissions: normalizedPermissions,
      p_is_active: Boolean(isActive)
    })
  }, session.access_token);

  if (!result?.success || result.user_id !== userId || result.branch_id !== branchId) {
    throw new Error("Secure staff assignment update confirm nahi hui.");
  }
  return result;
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
  const normalizedPermissions = normalizeModulePermissions(permissions);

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
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Login session ya business access nahi mila.");
  }
  if (session.role !== "admin") {
    throw new Error("Sirf business admin staff assignment deactivate kar sakta hai.");
  }
  if (!branchId || !userId) throw new Error("Branch aur user ID zaroori hain.");

  const rows = await getBranchMemberships(branchId);
  const membership = (Array.isArray(rows) ? rows : []).find(row => row.user_id === userId);
  if (!membership) return false;

  await saveBranchMembership({
    branchId,
    userId,
    role: membership.role,
    permissions: membership.permissions,
    isActive: false
  });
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

export async function getCloudStockTransfers() {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || session.offline) {
    throw new Error("Cloud stock transfer history ke liye online admin login zaroori hai.");
  }
  if (session.role !== "admin") {
    throw new Error("Stock transfers sirf business admin kar sakta hai.");
  }
  const rows = await request(
    `/rest/v1/stock_transfers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&order=created_at.desc&limit=500`,
    {},
    session.access_token
  );
  return Array.isArray(rows) ? rows.map(row => ({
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
  })) : [];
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
  if (session.role !== "admin") {
    throw new Error("Stock transfer sirf business admin kar sakta hai.");
  }
  const amount = Number(quantity);
  const cleanNote = String(note || "").trim();
  if (!sourceBranchId || !destinationBranchId || sourceBranchId === destinationBranchId || !productId) {
    throw new Error("Source branch, destination branch aur product select karein.");
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999) {
    throw new Error("Transfer quantity positive aur valid honi chahiye.");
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
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const cleanCode = String(code || "").trim().toUpperCase().replace(/\\s+/g, "");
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
    throw new Error("Online login, branch aur voucher select karna zaroori hai.");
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

export async function getCloudBranchExpenses(branchId, limit = 2000) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 2000));
  const rows = await request(
    `/rest/v1/expenses?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=expense_date.desc,created_at.desc&limit=${safeLimit}`,
    {},
    session.access_token
  );
  return (Array.isArray(rows) ? rows : []).map(item => ({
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
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(closingDate || ""))) {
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

export async function createCashOpeningBalance({ branchId, paymentMethod, amount, reference = "", idempotencyKey = createCloudIdempotencyKey() }) {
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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(idempotencyKey || ""))) {
    throw new Error("Opening balance retry key durust nahi.");
  }
  const result = await request(
    "/rest/v1/rpc/create_cash_opening_balance",
    {
      method: "POST",
      body: JSON.stringify({
        p_business_id: session.business_id,
        p_branch_id: branchId,
        p_payment_method: method,
        p_amount: Math.round(value * 100) / 100,
        p_idempotency_key: idempotencyKey,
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

export async function getCashRegisterClosings(branchId, limit = 100) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const safeLimit = Math.min(250, Math.max(1, Number(limit) || 100));
  const rows = await request(
    `/rest/v1/cash_register_closings?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=closing_date.desc,closed_at.desc&limit=${safeLimit}`,
    {},
    session.access_token
  );
  return Array.isArray(rows) ? rows : [];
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

export async function getCloudCashLedgerEntries(branchId, limit = 2000) {
  const session = getCurrentSession();
  if (!session?.access_token || !session?.business_id || !branchId || session.offline) {
    throw new Error("Online login aur branch select karna zaroori hai.");
  }
  const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 2000));
  const rows = await request(
    `/rest/v1/cash_ledger_entries?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=occurred_at.desc,created_at.desc&limit=${safeLimit}`,
    {},
    session.access_token
  );
  return (Array.isArray(rows) ? rows : []).map(entry => ({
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
    request(`/rest/v1/purchases?select=*&${filter}&order=purchase_date.desc,created_at.desc&limit=1000`, {}, session.access_token),
    getCloudBranchSuppliers(branchId)
  ]);
  const purchaseIds = (Array.isArray(purchaseRows) ? purchaseRows : []).map(row => row.id);
  const itemRows = purchaseIds.length
    ? await request(
        `/rest/v1/purchase_items?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&purchase_id=in.(${purchaseIds.map(encodeURIComponent).join(",")})&order=created_at.asc&limit=5000`,
        {},
        session.access_token
      )
    : [];
  const allocationRows = purchaseIds.length
    ? await request(
        `/rest/v1/supplier_payment_allocations?select=purchase_id,amount&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&purchase_id=in.(${purchaseIds.map(encodeURIComponent).join(",")})&limit=5000`,
        {},
        session.access_token
      )
    : [];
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
  const [events, suppliers, purchases] = await Promise.all([
    request(
      `/rest/v1/supplier_payment_events?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=payment_date.desc,created_at.desc&limit=2000`,
      {},
      session.access_token
    ),
    getCloudBranchSuppliers(branchId),
    getCloudBranchPurchases(branchId)
  ]);
  const eventRows = Array.isArray(events) ? events : [];
  const eventIds = eventRows.map(event => event.id).filter(Boolean);
  const allocationRows = eventIds.length
    ? await request(
        `/rest/v1/supplier_payment_allocations?select=payment_event_id,purchase_id,amount&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&payment_event_id=in.(${eventIds.map(encodeURIComponent).join(",")})&limit=5000`,
        {},
        session.access_token
      )
    : [];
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

  const rows = await request(
    `/rest/v1/suppliers?select=*&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}&order=name.asc`,
    {},
    session.access_token
  );

  return (Array.isArray(rows) ? rows : []).map(supplier => ({
    ...supplier,
    cloud_id: supplier.id,
    id: supplier.id
  }));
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
  const rows = await request(
    `/rest/v1/suppliers?id=eq.${encodeURIComponent(supplierId)}&business_id=eq.${encodeURIComponent(session.business_id)}&branch_id=eq.${encodeURIComponent(branchId)}`,
    { method: "DELETE", headers: { Prefer: "return=representation" } },
    session.access_token
  );
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Supplier delete confirm nahi hua. Permission aur branch access check karein.");
  }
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
    request(`/rest/v1/products?select=*&business_id=eq.${business}&branch_id=eq.${branch}&is_active=eq.true&order=name.asc`, {}, session.access_token),
    request(`/rest/v1/product_categories?select=id,name&business_id=eq.${business}&order=name.asc`, {}, session.access_token),
    request(`/rest/v1/stock_movements?select=*&business_id=eq.${business}&branch_id=eq.${branch}&order=created_at.desc&limit=1000`, {}, session.access_token)
  ]);
  const categoryById = new Map((Array.isArray(categoryRows) ? categoryRows : []).map(row => [String(row.id), row.name]));
  const products = (Array.isArray(productRows) ? productRows : []).map(row => ({
    ...row,
    cloud_id: row.id,
    category: categoryById.get(String(row.category_id)) || "",
    purchase: Number(row.purchase_price || 0),
    sale: Number(row.sale_price || 0),
    quantity: Number(row.quantity || 0),
    minimumStock: Number(row.minimum_stock ?? 5)
  }));
  const stockMovements = (Array.isArray(movementRows) ? movementRows : []).map(row => ({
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
    categories: (Array.isArray(categoryRows) ? categoryRows : []).map(row => row.name),
    categoryRows: Array.isArray(categoryRows) ? categoryRows : [],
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
  const deleted = await request(
    `/rest/v1/product_categories?id=eq.${encodeURIComponent(rows[0].id)}&business_id=eq.${business}`,
    { method: "DELETE", headers: { Prefer: "return=representation" } },
    session.access_token
  );
  if (!Array.isArray(deleted) || deleted.length !== 1) {
    throw new Error("Category delete confirm nahi hui. Permission ya linked records check karein.");
  }
  return true;
}



