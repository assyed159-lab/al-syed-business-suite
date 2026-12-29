import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { readRasterDimensions, isSafeLogoDimensions } from "./logoImageHeader.js";
import { readRequestBodyLimited } from "./readRequestBodyLimited.js";
import {
  ImageMagick,
  initializeImageMagick,
  MagickFormat
} from "npm:@imagemagick/magick-wasm@0.0.47";

const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") || "https://assyed159-lab.github.io")
  .split(",").map((value) => value.trim()).filter(Boolean);

const wasmBytes = await Deno.readFile(
  new URL("magick.wasm", import.meta.resolve("npm:@imagemagick/magick-wasm@0.0.47"))
);
await initializeImageMagick(wasmBytes);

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

async function parseJson(response: Response) {
  const raw = await response.text();
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

async function normalizeLogo(bytes: Uint8Array, declaredType: string, headerDimensions: { width: number; height: number }) {
  return await ImageMagick.read(bytes, async (image) => {
    const actualFormat = String(image.format || "").toLowerCase();
    const expectedFormats: Record<string, string[]> = {
      "image/png": ["png"],
      "image/jpeg": ["jpeg", "jpg"],
      "image/webp": ["webp"]
    };
    if (!(expectedFormats[declaredType] || []).includes(actualFormat)) {
      throw new Error("Image content aur declared file type match nahi karte.");
    }
    if (image.width !== headerDimensions.width || image.height !== headerDimensions.height || !isSafeLogoDimensions({ width: image.width, height: image.height })) {
      throw new Error("Logo dimensions 2048x2048 aur 4 megapixels ke andar honi chahiye.");
    }
    image.autoOrient();
    return await new Promise<Uint8Array>((resolve, reject) => {
      try {
        image.write(MagickFormat.Png, (data) => resolve(new Uint8Array(data)));
      } catch (error) {
        reject(error);
      }
    });
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const headers = corsHeaders(origin);
  if (!allowedOrigins.length || !origin || !allowedOrigins.includes(origin)) {
    return json(403, { success: false, message: "Application origin allowed nahi hai." }, origin);
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json(405, { success: false, message: "Method allowed nahi." }, origin);
  let boundedBody: Uint8Array;
  try {
    boundedBody = await readRequestBodyLimited(req, 1_100_000);
  } catch (error) {
    const tooLarge = error instanceof RangeError;
    return json(tooLarge ? 413 : 400, {
      success: false,
      message: tooLarge
        ? "Logo upload request size limit se bari hai."
        : "Image upload request durust nahi."
    }, origin);
  }

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  const anonKey = publishableKeys.default || Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceRoleKey = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!token || !supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(503, { success: false, message: "Logo upload service abhi configure nahi." }, origin);
  }

  let form: FormData;
  try {
    const boundedBodyBuffer = new ArrayBuffer(boundedBody.byteLength);
    new Uint8Array(boundedBodyBuffer).set(boundedBody);
    const boundedRequest = new Request(req.url, {
      method: "POST",
      headers: req.headers,
      body: boundedBodyBuffer
    });
    form = await boundedRequest.formData();
  } catch {
    return json(400, { success: false, message: "Image upload request durust nahi." }, origin);
  }

  const businessId = String(form.get("business_id") || "").trim();
  const file = form.get("file");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(businessId) || !(file instanceof File)) {
    return json(400, { success: false, message: "Business aur logo file required hain." }, origin);
  }
  const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
  if (!allowedTypes.includes(file.type) || file.size <= 0 || file.size > 1024 * 1024) {
    return json(400, { success: false, message: "Sirf 1 MB tak PNG, JPG ya WEBP logo upload karein." }, origin);
  }

  const userHeaders = { apikey: anonKey, Authorization: `Bearer ${token}`, Accept: "application/json" };
  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: userHeaders });
    if (!userResponse.ok) return json(401, { success: false, message: "Login session valid nahi." }, origin);
    const user = await parseJson(userResponse);
    if (!user?.id) return json(401, { success: false, message: "Login session valid nahi." }, origin);

    const adminResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/is_business_admin`, {
      method: "POST",
      headers: { ...userHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ p_business_id: businessId })
    });
    if (!adminResponse.ok || await adminResponse.text() !== "true") {
      return json(403, { success: false, message: "Sirf apni business ke authorized admin logo upload kar sakte hain." }, origin);
    }

    const entitlementUrl = new URL(`${supabaseUrl}/rest/v1/business_subscriptions`);
    entitlementUrl.searchParams.set("select", "status,current_period_starts_at,current_period_ends_at,white_label_enabled");
    entitlementUrl.searchParams.set("business_id", `eq.${businessId}`);
    entitlementUrl.searchParams.set("limit", "1");
    const entitlementResponse = await fetch(entitlementUrl, { headers: userHeaders });
    const entitlements = entitlementResponse.ok ? await parseJson(entitlementResponse) : null;
    const entitlement = Array.isArray(entitlements) ? entitlements[0] : null;
    const now = Date.now();
    const active = Boolean(
      entitlement &&
      entitlement.status === "active" &&
      entitlement.white_label_enabled === true &&
      (!entitlement.current_period_starts_at || Date.parse(entitlement.current_period_starts_at) <= now) &&
      Number.isFinite(Date.parse(entitlement.current_period_ends_at || "")) && Date.parse(entitlement.current_period_ends_at) > now
    );
    if (!active) return json(403, { success: false, message: "Custom logo ke liye active paid white-label subscription zaroori hai." }, origin);

    const inputBytes = new Uint8Array(await file.arrayBuffer());
    const headerDimensions = readRasterDimensions(inputBytes, file.type);
    if (!headerDimensions || !isSafeLogoDimensions(headerDimensions)) {
      return json(400, { success: false, message: "Logo file ka actual image header ya dimensions valid nahi hain." }, origin);
    }
    const cleanPng = await normalizeLogo(inputBytes, file.type, headerDimensions);
    if (!cleanPng.length || cleanPng.length > 1024 * 1024) {
      return json(413, { success: false, message: "Sanitized logo 1 MB limit se bari hai." }, origin);
    }

    // Supabase secret keys are API keys, not JWTs: send them only via apikey.
    // Keep the Bearer header only for legacy service_role JWT compatibility.
    const serviceHeaders: Record<string, string> = { apikey: serviceRoleKey };
    if (!serviceRoleKey.startsWith("sb_secret_")) {
      serviceHeaders.Authorization = `Bearer ${serviceRoleKey}`;
    }
    const logoPath = `${businessId}/logo/${crypto.randomUUID()}.png`;
    const cleanPngBuffer = new ArrayBuffer(cleanPng.byteLength);
    new Uint8Array(cleanPngBuffer).set(cleanPng);
    const uploadResponse = await fetch(
      `${supabaseUrl}/storage/v1/object/business-logos/${logoPath.split("/").map(encodeURIComponent).join("/")}`,
      {
        method: "POST",
        headers: { ...serviceHeaders, "Content-Type": "image/png", "x-upsert": "false" },
        body: cleanPngBuffer
      }
    );
    if (!uploadResponse.ok) {
      console.error("Sanitized logo Storage upload failed", uploadResponse.status);
      return json(502, { success: false, message: "Sanitized logo Storage mein save nahi ho saka." }, origin);
    }

    const previousUrl = new URL(`${supabaseUrl}/rest/v1/business_branding`);
    previousUrl.searchParams.set("select", "logo_path");
    previousUrl.searchParams.set("business_id", `eq.${businessId}`);
    previousUrl.searchParams.set("limit", "1");
    const previousResponse = await fetch(previousUrl, { headers: serviceHeaders });
    const previousRows = previousResponse.ok ? await parseJson(previousResponse) : null;
    const previousPath = Array.isArray(previousRows) ? previousRows[0]?.logo_path : "";

    const saveResponse = await fetch(`${supabaseUrl}/rest/v1/business_branding?on_conflict=business_id`, {
      method: "POST",
      // Re-authorize at the database write using the caller's JWT. RLS rechecks
      // current admin membership and active entitlement at commit time, closing
      // the gap between the earlier image-processing checks and this write.
      headers: { ...userHeaders, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ business_id: businessId, logo_path: logoPath, updated_at: new Date().toISOString() })
    });
    if (!saveResponse.ok) {
      await fetch(`${supabaseUrl}/storage/v1/object/business-logos`, {
        method: "DELETE",
        headers: { ...serviceHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: [logoPath] })
      }).catch(() => {});
      console.error("Sanitized logo reference update failed", saveResponse.status);
      return json(502, { success: false, message: "Logo reference save nahi ho saka." }, origin);
    }

    if (previousPath && previousPath !== logoPath) {
      await fetch(`${supabaseUrl}/storage/v1/object/business-logos`, {
        method: "DELETE",
        headers: { ...serviceHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: [previousPath] })
      }).catch((error) => console.warn("Previous logo cleanup failed", error));
    }
    return json(200, { success: true, logo_path: logoPath }, origin);
  } catch (error) {
    console.error("business-branding-logo failed", error);
    const message = error instanceof Error && /Image content|dimensions/.test(error.message)
      ? error.message
      : "Logo image decode ya security processing fail ho gayi.";
    return json(400, { success: false, message }, origin);
  }
});