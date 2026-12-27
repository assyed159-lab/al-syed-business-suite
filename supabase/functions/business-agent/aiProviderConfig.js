export function resolvePaidAiProviderConfig({ enabled, apiKey, model } = {}) {
  const secret = typeof apiKey === "string" ? apiKey.trim() : "";
  if (enabled !== "true" || !secret) return null;
  const selectedModel = typeof model === "string" && model.trim()
    ? model.trim()
    : "gpt-4o-mini";
  return { apiKey: secret, model: selectedModel };
}
