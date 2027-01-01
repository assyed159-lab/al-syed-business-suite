export function parseSupabaseAuthRedirect(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const error = params.get("error_description") || params.get("error");
  if (error) return { error: decodeURIComponentSafe(error) };
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  const type = params.get("type") || "";
  if (!accessToken || !refreshToken || !["invite", "recovery", "signup", "magiclink", "email"].includes(type)) return null;
  return { accessToken, refreshToken, type, expiresIn: Number(params.get("expires_in") || 3600), tokenType: params.get("token_type") || "bearer" };
}

function decodeURIComponentSafe(value) {
  try { return decodeURIComponent(value.replace(/\+/g, " ")); } catch { return value; }
}
