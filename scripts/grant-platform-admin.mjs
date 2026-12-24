import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateBootstrapTarget(user, expectedId, expectedEmail) {
  if (!user || user.id !== expectedId) {
    throw new Error("Supabase returned a different account than the explicitly selected user ID.");
  }
  if (String(user.email || "").trim().toLowerCase() !== expectedEmail) {
    throw new Error("The account email does not match PLATFORM_ADMIN_EXPECTED_EMAIL.");
  }
  if (!user.email_confirmed_at) {
    throw new Error("The selected account email must be confirmed before platform-admin access is granted.");
  }
  return user.app_metadata?.platform_admin === true;
}

async function readUser(baseUrl, serviceKey, userId, fetchImpl) {
  const response = await fetchImpl(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.msg || payload.message || "Could not read the selected Supabase Auth user.");
  return payload.user || payload;
}

export async function grantPlatformAdmin({ env = process.env, args = process.argv.slice(2), fetchImpl = fetch } = {}) {
  if (!args.includes("--confirm-platform-admin-bootstrap")) {
    throw new Error("Refusing to change Auth metadata. Re-run only with --confirm-platform-admin-bootstrap after owner authorization.");
  }
  const baseUrl = String(env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const userId = String(env.PLATFORM_ADMIN_USER_ID || "").trim();
  const expectedEmail = String(env.PLATFORM_ADMIN_EXPECTED_EMAIL || "").trim().toLowerCase();
  if (!/^https:\/\//i.test(baseUrl) || !serviceKey || !UUID.test(userId) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(expectedEmail)) {
    throw new Error("Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PLATFORM_ADMIN_USER_ID and PLATFORM_ADMIN_EXPECTED_EMAIL.");
  }

  const current = await readUser(baseUrl, serviceKey, userId, fetchImpl);
  if (validateBootstrapTarget(current, userId, expectedEmail)) {
    return { changed: false, userId, email: expectedEmail, platformAdmin: true };
  }

  const updatedMetadata = { ...(current.app_metadata || {}), platform_admin: true };
  const response = await fetchImpl(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: "PUT",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ app_metadata: updatedMetadata }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.msg || payload.message || "Supabase rejected the platform-admin metadata update.");

  const verified = await readUser(baseUrl, serviceKey, userId, fetchImpl);
  if (!validateBootstrapTarget(verified, userId, expectedEmail)) {
    throw new Error("Supabase did not confirm platform-admin access after the update.");
  }
  return { changed: true, userId, email: expectedEmail, platformAdmin: true };
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  grantPlatformAdmin()
    .then(result => {
      console.log(result.changed ? "Platform Admin access granted and verified." : "The selected account is already Platform Admin.");
      console.log(`Verified account: ${result.email} (${result.userId})`);
    })
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
