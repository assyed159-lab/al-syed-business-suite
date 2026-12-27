
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

function normalizeBasePath(value) {
  const candidate = String(value || "/al-syed-business-suite/").trim();
  if (candidate === "/") return "/";
  const withLeadingSlash = candidate.startsWith("/") ? candidate : `/${candidate}`;
  let normalized = withLeadingSlash;
  while (normalized.length > 1 && normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }
  return normalized === "/" ? "/" : `${normalized}/`;
}

const basePath = normalizeBasePath(process.env.VITE_BASE_PATH);

export default defineConfig({
  // GitHub Pages uses the repository subpath by default. Set VITE_BASE_PATH=/
  // when deploying to the root of a future custom domain or own server.
  base: basePath,
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["al-syed-icon.svg"],
      manifest: {
        name: "Al Syed Business Suite",
        short_name: "Al Syed Suite",
        description: "Professional Business Management Software by Al Syed Group",
        theme_color: "#101827",
        background_color: "#f3f6fb",
        display: "standalone",
        start_url: basePath,
        scope: basePath,
        icons: [
          {
            src: "al-syed-icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any"
          }
        ]
      },
      workbox: {
        globPatterns: [
          "**/*.{js,css,html,svg,png,ico,woff2}"
        ],
        navigateFallback: "index.html"
      }
    })
  ]
});
