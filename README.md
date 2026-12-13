# ProfitPilot AI

ProfitPilot AI is an embedded Shopify app designed to become an evidence-backed AI business manager for merchants.

## Phase 1 foundation

This repository uses Node 22, npm workspaces, TypeScript, Shopify's React Router embedded-app packages, Prisma/PostgreSQL, Vitest, and GitHub Actions. No Shopify, database, Redis, or OpenAI credentials are committed.

## Local setup

1. Install Node 22 and npm 10.
2. Copy `.env.example` to `.env` and supply local credentials.
3. Copy `shopify.app.toml.example` to `shopify.app.toml`, then replace all placeholders after creating the app in Shopify Dev Dashboard.
4. Run `npm install`.
5. Run `npm run dev` to start the embedded app through Shopify CLI once the app is linked.

Run quality checks with `npm run lint`, `npm run typecheck`, `npm run test`, and `npm run build`.

## Git workflow

`main` is the default integration branch. Work on short-lived feature branches, keep commits scoped to a single phase or change, and merge only after the quality checks pass.

## Next phase

Phase 2 adds the approved multi-tenant Prisma schema, migrations, and tenant-safe data access layer.

