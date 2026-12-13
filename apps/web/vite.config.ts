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
const allowedHosts = host === "localhost" ? ["localhost"] : [host, "localhost"];

const hmrConfig =
  host === "localhost"
    ? {
        protocol: "ws",
        host: "localhost",
        port: 64999,
        clientPort: 64999,
      }
    : {
        protocol: "wss",
        host,
        port: Number(process.env.FRONTEND_PORT) || 8002,
        clientPort: 443,
      };

export default defineConfig({
  server: {
    allowedHosts,
    cors: {
      preflightContinue: true,
    },
    port: Number(process.env.PORT || 3000),
    hmr: hmrConfig,
    fs: {
      allow: ["app", "node_modules", "../../packages", "../../node_modules"],
    },
  },
  plugins: [reactRouter()],
  build: {
    assetsInlineLimit: 0,
  },
}) satisfies UserConfig;
