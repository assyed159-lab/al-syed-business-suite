
/**
 * Al Syed Business Suite
 * Supabase Authentication and Business Access
 *
 * IMPORTANT:
 * Browser mein sirf Publishable Key use karein.
 * Service Role Key kabhi yahan paste na karein.
 */

const SUPABASE_URL =
  "https://aislofgcolnmkredddab.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_FXD-93dpE2pVwMmZMD5Oqw_hgk44cRz";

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

  headers.set("apikey", SUPABASE_PUBLISHABLE_KEY);
  headers.set("Accept", "application/json");
  headers.set(
    "Authorization",
    `Bearer ${token || SUPABASE_PUBLISHABLE_KEY}`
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
  } catch (error) {
    throw new Error(
      "Supabase connection nahi ho saka. Internet connection check karein."
    );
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
    const message =
      body?.msg ||
      body?.message ||
      body?.error_description ||
      body?.error ||
      `Supabase error (${response.status})`;

    throw new Error(message);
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

  if (
    !Array.isArray(businessRows) ||
    businessRows.length !== 1 ||
    !Array.isArray(groupRows) ||
    groupRows.length !== 1
  ) {
    throw new Error(
      "Is account ki valid Business aur Group membership nahi mili."
    );
  }

  const membership = businessRows[0];
  const groupMembership = groupRows[0];

  if (!membership.business_id || !groupMembership.group_id) {
    throw new Error(
      "Business aur Group mapping mukammal nahi."
    );
  }

  const businessRowsById = await request(
    `/rest/v1/businesses?select=id,name,group_id&id=eq.${encodeURIComponent(membership.business_id)}&limit=1`,
    {},
    accessToken
  );

  const business = businessRowsById?.[0];

  if (
    !business?.id ||
    business.group_id !== groupMembership.group_id
  ) {
    throw new Error(
      "Business aur Group mapping match nahi karti."
    );
  }

  const isAdmin =
    ["owner", "admin"].includes(
      String(groupMembership.role || "").toLowerCase()
    ) ||
    ["owner", "admin"].includes(
      String(membership.role || "").toLowerCase()
    );

  return {
    id: userId,
    role: isAdmin ? "admin" : "staff",
    business_id: business.id,
    business_name: business.name,
    group_id: groupMembership.group_id,
    business_role: membership.role,
    group_role: groupMembership.role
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
    expires_at:
      Date.now() + Number(auth.expires_in || 3600) * 1000,
    token_type: auth.token_type || "bearer",
    user: {
      id: auth.user.id,
      email: auth.user.email || null
    },
    email: auth.user.email || null,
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

export async function restoreSession() {
  let saved;

  try {
    saved = JSON.parse(
      localStorage.getItem(SESSION_KEY) || "null"
    );
  } catch {
    saveSession(null);
    return null;
  }

  if (
    !saved?.access_token ||
    !saved?.refresh_token ||
    !saved?.user?.id
  ) {
    return null;
  }

  let auth;

  try {
    auth = await request(
      "/auth/v1/user",
      { method: "GET" },
      saved.access_token
    );
  } catch (error) {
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

      if (!refreshed?.user?.id) {
        throw new Error("Session refresh nahi ho saka.");
      }

      const next = await completeSession(refreshed);

      if (next.user.id !== saved.user.id) {
        throw new Error("Session user mismatch.");
      }

      return next;
    } catch (refreshError) {
      saveSession(null);

      if (/network|connection|fetch/i.test(String(error.message))) {
        throw error;
      }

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
      email: auth.email || null
    };

    saveSession(restored);
    return restored;
  } catch (error) {
    if (/network|connection|fetch/i.test(String(error.message))) {
      throw error;
    }

    saveSession(null);
    return null;
  }
}

export async function signOut() {
  let saved;

  try {
    saved = JSON.parse(
      localStorage.getItem(SESSION_KEY) || "null"
    );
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
