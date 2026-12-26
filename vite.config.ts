/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Local development: the API runs on :4100 and is reached through this dev server (/v1),
 * so a phone test needs only one public address (the tunnel to this server).
 * Production: VITE_API_URL points at yenestore-api.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    strictPort: true,
    // Phone tests reach this server through a temporary tunnel address.
    allowedHosts: [".trycloudflare.com"],
    proxy: {
      "/v1": "http://127.0.0.1:4100",
      // Local photo storage (RustFS in yenestore-api's docker compose), so phones on the tunnel
      // can upload and see photos through this one address.
      "/s3": {
        target: "http://127.0.0.1:9040",
        // Storage must see its own host name, not the tunnel's (path-style buckets).
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/s3/, ""),
      },
    },
  },
  build: {
    // Telegram's in-app WebViews: iOS 15+ WKWebView and Android System WebView 100+.
    target: ["es2022", "safari15", "chrome100"],
    cssTarget: ["safari15", "chrome100"],
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
