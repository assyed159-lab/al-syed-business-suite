export const BUSINESS_SETTINGS_CACHE_PREFIX = "alsyed_suite_business_settings_";

export function businessSettingsCacheKey(businessId) {
  const id = String(businessId || "").trim();
  return id ? BUSINESS_SETTINGS_CACHE_PREFIX + id : "";
}

export function readBusinessSettingsCache(storage, businessId, fallback) {
  const key = businessSettingsCacheKey(businessId);
  if (!key) return { ...fallback };
  try {
    const saved = JSON.parse(storage.getItem(key) || "null");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return { ...fallback };
    return { ...fallback, ...saved };
  } catch {
    return { ...fallback };
  }
}

export function writeBusinessSettingsCache(storage, businessId, settings) {
  const key = businessSettingsCacheKey(businessId);
  if (!key) throw new Error("Business identity ke baghair settings cache save nahi ho sakti.");
  storage.setItem(key, JSON.stringify(settings));
  return key;
}
