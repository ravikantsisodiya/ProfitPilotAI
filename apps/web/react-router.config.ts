import type { Config } from "@react-router/dev/config";

function getAppHost(): string | null {
  const raw = process.env.SHOPIFY_APP_URL;
  if (!raw) return null;
  try {
    return new URL(raw).host;
  } catch {
    return null;
  }
}

const appHost = getAppHost();

export default {
  appDirectory: "app",
  buildDirectory: "build",
  ssr: true,
  allowedActionOrigins: [
    ...(appHost ? [appHost] : []),
    ...(process.env.NODE_ENV !== "production"
      ? ["*.trycloudflare.com", "*.ngrok-free.app", "localhost:60668", "localhost:3000"]
      : []),
  ],
} satisfies Config;
