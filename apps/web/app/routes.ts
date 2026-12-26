import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  layout("routes/app.layout.tsx", [
    index("routes/app.tsx"),
    route("alerts", "routes/alerts.tsx"),
    route("products", "routes/products.tsx"),
    route("orders", "routes/orders.tsx"),
    route("analytics", "routes/analytics.tsx"),
    route("ai", "routes/ai.tsx"),
    route("plans", "routes/plans.tsx"),
  ]),
  route("health", "routes/health.ts"),
  route("auth/login", "routes/auth.login.tsx"),
  route("auth/*", "routes/auth.ts"),
  route("webhooks/app/uninstalled", "routes/webhooks.app.uninstalled.ts"),
  route("webhooks/compliance", "routes/webhooks.compliance.ts"),
  route("api/sync/products", "routes/api.sync.products.ts"),
] satisfies RouteConfig;
