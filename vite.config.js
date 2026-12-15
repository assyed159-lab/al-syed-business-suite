
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "/al-syed-business-suite/",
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
        start_url: "/al-syed-business-suite/",
        scope: "/al-syed-business-suite/",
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
