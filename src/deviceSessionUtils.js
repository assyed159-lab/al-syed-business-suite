export function applyDeviceSessionTokenHeader(headers, token, path) {
  const existing = headers.get("x-client-info") || "";
  const parts = existing
    .split(";")
    .map(value => value.trim())
    .filter(value => value && !/^device-token=/i.test(value));

  // Never forward device credentials to Supabase Auth endpoints. Remove a
  // stale token if a caller supplied a previously decorated x-client-info.
  if (String(path || "").startsWith("/auth/v1/")) {
    if (parts.length) headers.set("x-client-info", parts.join("; "));
    else if (existing) headers.delete("x-client-info");
    return headers;
  }

  if (typeof token === "string" && token.length === 64) {
    if (!parts.length) parts.push("al-syed-business-suite");
    parts.push(`device-token=${token}`);
  }

  if (parts.length) headers.set("x-client-info", parts.join("; "));
  else if (existing) headers.delete("x-client-info");

  return headers;
}
