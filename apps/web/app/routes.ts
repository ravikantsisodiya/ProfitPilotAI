import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [index("routes/app.tsx"), route("health", "routes/health.ts"), route("auth/*", "routes/auth.ts"), route("webhooks/app-uninstalled", "routes/webhooks.app.uninstalled.ts"), route("api/sync/products", "routes/api.sync.products.ts")] satisfies RouteConfig;

