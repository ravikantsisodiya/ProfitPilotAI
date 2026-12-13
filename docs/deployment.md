# Production deployment

Deploy the web service and worker separately. Set `DATABASE_URL`, `REDIS_URL`, Shopify credentials, `OPENAI_API_KEY`, and `SHOPIFY_SESSION_ENCRYPTION_KEY` only in the hosting provider's secret manager. Apply Prisma migrations before enabling webhooks, serve HTTPS, and configure `/health` as the liveness endpoint.

Before release, run `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test`, and `npm run build`. Configure the production application URL and webhook URLs in Shopify Dev Dashboard, then verify install, uninstall, GDPR, and token-refresh flows against a development store.
