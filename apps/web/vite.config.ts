import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, type UserConfig } from "vite";

// Shopify CLI may supply HOST before SHOPIFY_APP_URL is aligned.
if (
  process.env.HOST &&
  (!process.env.SHOPIFY_APP_URL || process.env.SHOPIFY_APP_URL === process.env.HOST)
) {
  process.env.SHOPIFY_APP_URL = process.env.HOST;
  delete process.env.HOST;
}

const host = new URL(process.env.SHOPIFY_APP_URL || "http://localhost").hostname;

const hmrConfig =
  host === "localhost"
    ? undefined
    : {
        protocol: "wss" as const,
        host,
        port: Number(process.env.FRONTEND_PORT) || 8002,
        clientPort: 443,
      };

export default defineConfig({
  server: {
    allowedHosts: true,
    cors: {
      preflightContinue: true,
    },
    port: Number(process.env.PORT || 3000),
    ...(hmrConfig ? { hmr: hmrConfig } : {}),
    fs: {
      allow: ["app", "node_modules", "../../packages", "../../node_modules"],
    },
  },
  plugins: [reactRouter()],
  build: {
    assetsInlineLimit: 0,
  },
}) satisfies UserConfig;
